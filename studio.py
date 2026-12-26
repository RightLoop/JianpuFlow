"""Local-only launcher and standalone score builder."""
import argparse
import io
import base64
import json
import re
import tempfile
import threading
import webbrowser
from email.parser import BytesParser
from email.policy import default
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image

from recognize import ROOT, recognize
import soundfonts

WEB = ROOT/'web'
BUSY = threading.Lock()


def document(score):
    def read(file):
        return (WEB/file).read_text(encoding='utf8')
    mark=(ROOT/"docs"/"mark.svg").read_text(encoding="utf8")
    favicon=base64.b64encode(mark.encode("utf8")).decode("ascii")
    data=json.dumps(score,ensure_ascii=False).replace('<',r'\u003c')
    worker='\n'.join(read(f) for f in ('vendor/piano-core.js','piano.js','piano-worker.js'))
    return (read('index.html').replace('/*CSS*/',read('style.css')+'\n'+read('vocal.css')+'\n'+read('piano.css'))
            .replace('<!--MARK-->',mark)
            .replace('</title>','</title><link rel="icon" href="data:image/svg+xml;base64,'+favicon+'">')
            .replace('<!--VOCAL-->',read('vocal.html'))
            .replace('<!--ICONS-->',read('icons.svg'))
            .replace('/*DSP*/',read('dsp.js'))
            .replace('/*MATCH*/',read('matching.js'))
            .replace('/*WORKER*/',read('worker.js'))
            .replace('/*CORE*/',read('score.js'))
            .replace('/*APP*/','\n'.join(read(f) for f in ('subtitles.js','review.js','app.js','subtitle-ui.js','vocal.js','ui.js','piano.js','piano-ui.js','player.js')))
            .replace('/*PIANO_WORKER*/',worker.replace('</script',r'<\/script'))
            .replace('__PROJECT__',data))


def check(data):
    with Image.open(io.BytesIO(data)) as im:
        if im.format not in ('JPEG','PNG') or im.width*im.height>24000000:
            raise ValueError('仅支持 2400 万像素以内的 PNG、JPG')
        im.verify()


class LocalStudio(ThreadingHTTPServer):
    def __init__(self, address, score):
        self.closing=threading.Event()
        self.home=document(score)
        super().__init__(address,Studio)

    def run(self):
        try:
            self.serve_forever(poll_interval=.15)
        except KeyboardInterrupt:
            pass
        finally:
            self.closing.set()
            # Let an active recognition finish and clean its temporary files.
            with BUSY:
                pass


class Studio(BaseHTTPRequestHandler):
    timeout=30

    def log_request(self, code='-', size='-'):
        pass

    def answer(self, code, body, mime='text/plain'):
        payload=body.encode('utf8')
        self.send_response(code)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(payload)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Frame-Options','DENY')
        try:
            self.end_headers()
            self.wfile.write(payload)
        except ConnectionError:
            pass  # The tab closed while recognition was running.

    def local(self):
        return self.headers.get('Host')==f'127.0.0.1:{self.server.server_port}'

    def do_GET(self):
        if self.local() and self.path=='/pianos':
            prefs=soundfonts.ROOT/'piano-preset.json'
            return self.answer(200,json.dumps(dict(banks=soundfonts.installed(),
                preset=prefs.read_text('utf8') if prefs.is_file() else '')),'application/json')
        if not self.local() or self.path!='/':
            return self.answer(404,'')
        self.answer(200,self.server.home,'text/html')

    def piano(self):
        size=int(self.headers.get('Content-Length',0))
        if not 0<size<=256*1024:
            return self.answer(400,'无效请求')
        try:
            request=json.loads(self.rfile.read(size))
            if self.path=='/piano-preset':
                if size>2048 or not isinstance(request,dict):
                    return self.answer(400,'预设格式错误')
                soundfonts.ROOT.mkdir(exist_ok=True)
                (soundfonts.ROOT/'piano-preset.json').write_text(json.dumps(request),'utf8')
                return self.answer(200,'已保存')
            key=request['bank']
            if key not in soundfonts.BANKS:
                return self.answer(400,'未知音源')
            if self.path=='/piano-install':
                soundfonts.install(key)
                return self.answer(200,'已安装')
            parts=soundfonts.piano_parts(key,request['pairs'])
            src=(soundfonts.FONTS/(key+'.sf2')).open('rb')
        except Exception as err:
            print(err)
            return self.answer(400,'音源不可用，请检查网络和本机音色包。')
        with src:
            try:
                self.send_response(200)
                self.send_header('Content-Type','application/octet-stream')
                self.send_header('Cache-Control','no-store')
                self.send_header('Content-Length',str(sum(p[1] if isinstance(p,tuple) else len(p) for p in parts)))
                self.end_headers()
                for part in parts:
                    if isinstance(part,tuple):
                        offset,length=part
                        src.seek(offset)
                        while length:
                            chunk=src.read(min(1024**2,length))
                            if not chunk:
                                return
                            self.wfile.write(chunk)
                            length-=len(chunk)
                    else:
                        self.wfile.write(part)
            except ConnectionError:
                pass

    def do_POST(self):
        if (not self.local() or self.path not in ('/recognize','/lyrics','/shutdown','/piano','/piano-install','/piano-preset')
                or self.headers.get('X-JianpuFlow')!='1'
                or self.headers.get('Origin')!='http://'+self.headers['Host']):
            return self.answer(403,'仅允许本机页面访问')
        if self.path=='/piano':
            return self.piano()
        if not BUSY.acquire(False):
            return self.answer(409,'正在识别或安装音色，请稍后再试。')
        try:
            if self.server.closing.is_set():
                return self.answer(503,'工作室正在退出。')
            if self.path in ('/piano-install','/piano-preset'):
                return self.piano()
            if self.path=='/shutdown':
                self.server.closing.set()
                self.answer(200,'工作室已退出')
                # shutdown waits for serve_forever, so call it from this
                # request thread, never from the server's main loop.
                self.server.shutdown()
                return
            size=int(self.headers.get('Content-Length',0))
            if self.path=='/lyrics':
                import numpy as np
                from lyrics import transcribe
                rate=int(self.headers.get('X-Sample-Rate','0'))
                if not 8000<=rate<=96000 or size%4 or not 0<size<=rate*4*600:
                    return self.answer(413,'请使用 10 分钟以内的录音')
                pcm=np.frombuffer(self.rfile.read(size),dtype='<f4')
                if not np.isfinite(pcm).all():
                    return self.answer(400,'无效的音频采样')
                words=transcribe(pcm,rate)
                return self.answer(200,json.dumps(words),'application/json')
            if not 0<size<50*1024**2:
                return self.answer(413,'图片合计需小于 50 MB')
            prefix=('Content-Type: '+self.headers.get('Content-Type','')+'\r\n\r\n').encode()
            msg=BytesParser(policy=default).parsebytes(prefix+self.rfile.read(size))
            with tempfile.TemporaryDirectory() as folder:
                paths=[]
                for part in msg.iter_parts():
                    if len(paths)>=20:
                        raise ValueError('每次最多识别 20 页')
                    buf=part.get_payload(decode=True)
                    check(buf)
                    ext='.png' if buf.startswith(b'\x89PNG') else '.jpg'
                    p=Path(folder)/(str(len(paths))+ext)
                    p.write_bytes(buf)
                    paths.append(p)
                if not paths:
                    raise ValueError('请先选择图片')
                score=recognize(paths)
            self.answer(200,json.dumps(score,ensure_ascii=False),'application/json')
        except (ValueError,RuntimeError) as err:
            self.answer(400,str(err))
        except Exception as err:
            print(err)
            self.answer(500,'歌词识别失败，请检查本地模型' if self.path=='/lyrics' else '无法识别，请检查图片或尝试分批导入')
        finally:
            BUSY.release()


def main():
    ap=argparse.ArgumentParser(prog='jianpuflow',description='JianpuFlow · 简谱有声')
    ap.add_argument('folder',nargs='?',type=Path)
    ap.add_argument('--project',type=Path,help='Open a saved .jianpuflow project on the local server')
    ap.add_argument('--output',type=Path)
    ap.add_argument('--no-browser',action='store_true')
    ap.add_argument('--port',type=int,default=0)
    args=ap.parse_args()
    score=None
    if args.project:
        if args.folder or args.output or args.project.suffix.lower() not in ('.jianpuflow','.sim2midi'):
            ap.error('请指定一个 .jianpuflow 或旧版 .sim2midi 工程')
        score=json.loads(args.project.read_text(encoding='utf-8-sig'))
    if args.folder:
        paths=[p for p in args.folder.iterdir() if p.suffix.lower() in ('.png','.jpg','.jpeg')]
        paths.sort(key=lambda p:[int(t) if t.isdigit() else t.lower() for t in re.split(r'(\d+)',p.name)])
        if paths:
            for p in paths:
                check(p.read_bytes())
            score=recognize(paths)
    if args.output:
        if not score:
            ap.error('请提供包含图片的文件夹')
        args.output.mkdir(parents=True,exist_ok=True)
        preview=document(score)
        (args.output/'preview.html').write_text(preview,encoding='utf8')
        demo=preview.replace('</html>', '<script>vocalPreview()</script></html>')
        (args.output/'vocal.html').write_text(demo,encoding='utf8')
        (args.output/'score.jianpuflow').write_text(json.dumps(score,ensure_ascii=False),encoding='utf8')
        print(len(score['bars']),'bars',score['warnings'])
        return
    with LocalStudio(('127.0.0.1',args.port),score) as server:
        url=f'http://127.0.0.1:{server.server_port}/'
        print(url,flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        print('JianpuFlow · 简谱有声　使用页面右上角的“退出”，或在此窗口按 Ctrl+C 停止工作室。',flush=True)
        server.run()
    print('JianpuFlow 已退出。',flush=True)


if __name__=='__main__':
    main()
