"""Dolce adapter and geometric recovery for paired digital piano scores."""
import base64
import re
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent
ENGINE = ROOT / '.local/dolce/dolce-cli-0.9.1-win32-x64/dolce.exe'
TICKS = 480


def event(pitches, duration, x=None, tie=False):
    return dict(pitches=pitches, ticks=duration, x=x, tie=tie, lyric='', voice=0)


def classify(crop):
    """Measure stem width, horizontal strokes and the position of the counter."""
    h, w = crop.shape
    if w < h * .5:
        return 1
    density = cv2.resize(crop * 255, (6, 6), interpolation=cv2.INTER_AREA).mean(1)
    if density[-1] > 195:
        return 2
    if density[0] > 175:
        return 7 if density[2] < 103 else 5
    if density[-1] < 105 and density[4] > 148:
        return 4
    if density[3] < 127:
        return 3
    return 6 if density[1] < 138 else 0


def dots_at(dots, x, y, unit, lines):
    # Assign octave dots relative to their own digit, including stacked chords.
    offsets = []
    for dx, dy in dots:
        if abs(x - dx) > .23 * unit:
            continue
        offsets.append((dy-y)/unit)
    # A dot belonging to the next chord tone must not reverse this octave.
    if any(-.45 < d < -.26 for d in offsets):
        return 1 + int(any(-.79 < d < -.62 for d in offsets))
    return -sum(1.25 + lines*.27 < d < 1.88 + lines*.27 for d in offsets)


def read_row(gray, components, top, bottom, borders, unit, right):
    base = top + .93*unit if right else bottom - 1.86*unit
    floor = top - 7*unit if right else top + 3*unit
    items = [b for b in components if borders[0]+unit*.25 < b[0] < borders[-1]
             and floor < b[1] < base + 2.4*unit]
    dots = [(x+w/2, y+h/2) for x,y,w,h,_ in items if .13*unit < h < .29*unit
            and .13*unit < w < .29*unit]
    bars = [(x,y,w) for x,y,w,h,_ in items if .08*unit < h < .2*unit and w > .52*unit]
    digits = []
    for x,y,w,h,_ in items:
        # An arc can touch a digit. Segment the baseline band independently.
        if y < base-.25*unit and abs(y+h-base-unit)<.12*unit and w>unit:
            y,h=round(base),round(unit)
            columns=np.flatnonzero((gray[y:y+h,x:x+w]<180).sum(0)>.1*unit)
            if not len(columns):
                continue
            columns=max(np.split(columns,np.flatnonzero(np.diff(columns)>1)+1),key=len)
            x+=int(columns[0])
            w=int(columns[-1]-columns[0]+1)
        if .88*unit < h < 1.1*unit and .26*unit < w < .87*unit and y < base+.18*unit:
            crop = gray[y:y+h,x:x+w]
            ink = crop < 180
            d = classify(ink.astype(np.uint8))
            digits.append((x+w/2,y,d,bool(crop[ink].mean()>88)))
    # Detect a tuplet by its small numeral above the centre note.
    triplets = [x+w/2 for x,y,w,h,_ in items if .61*unit<h<.74*unit and
                .38*unit<w<.54*unit and .95*unit < base-y < 1.86*unit]
    measures = []
    for start,end in zip(borders,borders[1:]):
        row = []
        main = sorted(d for d in digits if start<d[0]<end and abs(d[1]-base)<.16*unit)
        for x,y,d,tied in main:
            n = sum(bx-1<=x<=bx+bw+1 and 1.1*unit<by-y<1.94*unit for bx,by,bw in bars)
            chord = []
            for tone in sorted((a for a in digits if abs(a[0]-x)<unit*.28),
                               key=lambda a:-a[1]):
                if chord and chord[-1][1]-tone[1] > 2.7*unit:
                    break
                chord.append(tone)
            chord.reverse()
            pitches = []
            for cx,cy,num,_ in chord:
                if num:
                    octaves = dots_at(dots,cx,cy,unit,n if cy==y else 0)
                    pitches.append([num,octaves,0])
            dotted = any(.37*unit<dx-x<.79*unit and abs(dy-y-.52*unit)<.2*unit for dx,dy in dots)
            duration = (720 if dotted else TICKS) >> min(n,3)
            row.append(event(pitches,duration,round(x),tied))
        for mid in triplets:
            for i in range(1,len(row)-1):
                if abs(row[i]['x']-mid)<.24*unit:
                    for note in row[i-1:i+2]:
                        note['ticks'] = round(note['ticks']*2/3)
        for bx,by,bw in bars:
            if start<bx<end and .31*unit<by-base<.61*unit and row:
                preceding = [a for a in row if a['x']<bx]
                if preceding:
                    preceding[-1]['ticks'] += TICKS
        measures.append(row)
    return measures


def paired(image, lyrics, warnings, page):
    gray = image.max(axis=2)
    components = cv2.connectedComponentsWithStats((gray < 180).astype('uint8'))[2][1:].tolist()
    width = gray.shape[1]
    # A solid system connector spans both hands. Short barlines delimit measures.
    groups = [(x,y,w,h) for x,y,w,h,a in components if x<width*.28 and
              h>width*.085 and 20*w<h and a>.91*w*h]
    result = []
    last_bottom = 0
    for left,top,thick,height in sorted(groups,key=lambda g:g[1]):
        bottom = top + height
        ends = sorted(x for x,y,w,h,z in components if x>left and abs(y+h-bottom)<thick*1.6
                      and 12*thick<h<26*thick and .55*thick<w<2.4*thick)
        if not ends:
            continue
        unit = np.median([h for x,y,w,h,z in components if x in ends and abs(y+h-bottom)<thick*1.6])/2.8
        borders = [left]
        for x in ends:
            if x-borders[-1] > 2*unit:
                borders.append(x)
        area = [b for b in components if last_bottom<b[1]<bottom+unit]
        hands = [read_row(gray,area,top,bottom,borders,float(unit),r) for r in (True,False)]
        last_bottom = bottom
        if not any(hands[0]) or not any(hands[1]):
            continue
        band = image[round(top+3.40*unit):round(top+4.39*unit)]
        colored = (band[:,:,2].astype(int)-band[:,:,0] > 55)
        # A grey / black lyric line can occupy the same slot in a printout.
        # Require several columns of ink so isolated octave dots don't qualify.
        if not colored.any() and lyrics:
            ink=band.max(axis=2)<186
            if ink.sum()>.12*unit**2 and height>8.6*unit:
                colored=ink
        if colored.any():
            if lyrics:
                words = lyrics.pop(0)
                notes = [n for bar in hands[0] for n in bar if n['pitches'] and not n['tie']]
                targets = [n for n in notes if colored[:,n['x']-int(.31*unit):n['x']+int(.31*unit)].sum()>.045*unit**2]
                if len(words)!=len(targets):
                    warnings.append(f'第 {page+1} 页第 {len(result)+1} 个小节附近，歌词 {len(words)} 字，候选位置 {len(targets)} 个，请核对')
                for n,char in zip(targets,words):
                    n['lyric'] = char
            else:
                warnings.append(f'第 {page+1} 页有未读出的彩色歌词')
        for i,(rh,lh) in enumerate(zip(*hands)):
            result.append(dict(hands=[rh,lh],page=page,
                box=[borders[i],top,borders[i+1],bottom]))
    return result


def parse123(text, page):
    """Fallback for ordinary melody pages without piano braces."""
    bars = []
    part = 1
    targets = []
    for line in text.splitlines():
        if line.startswith('V:'):
            part = line[2:].strip()
        elif line.startswith('w:') and part==1:
            for note,char in zip(targets,re.sub(r'\s','',line[2:])):
                note['lyric'] = '' if char=='/' else char
        elif not line or line[0]=='%' or ':' in line[:2]:
            continue
        elif str(part)=='1':
            part = 1
            targets = []
            for measure in line.split('|'):
                row = []
                triple = 0
                for m in re.finditer(r'(\(3:)|([#b]?)([0-7])([,\x27]*)(_*)(\.?)(-*)',measure):
                    if m[1]:
                        triple=3
                        continue
                    num=int(m[3])
                    octaves=m[4].count("'")-m[4].count(',')
                    pitch = [num,octaves,{'#':1,'b':-1,'':0}[m[2]]]
                    ticks=(720 if m[6] else 480)>>len(m[5])
                    if triple:
                        ticks=round(ticks*2/3)
                        triple-=1
                    row.append(event([pitch] if num else [],ticks+480*len(m[7])))
                    if num:
                        targets.append(row[-1])
                if row:
                    bars.append(dict(hands=[row,[]],page=page,box=None))
    return bars


def assemble(paths, texts):
    warnings, bars, pages = [], [], []
    def first(regex,default):
        match=re.search(regex,texts[0],re.M)
        return match[1].strip() if match else default
    for i,(p,text) in enumerate(zip(paths,texts)):
        data = p.read_bytes()
        im = cv2.imdecode(np.frombuffer(data,np.uint8),cv2.IMREAD_COLOR)
        if im is None:
            raise ValueError('图片解码失败')
        mime = 'png' if data.startswith(b'\x89PNG') else 'jpeg'
        pages.append('data:image/'+mime+';base64,'+base64.b64encode(data).decode())
        lyrics=[re.sub(r'[/\s]','',l) for l in re.findall(r'^w:(.+)',text,re.M)]
        new = paired(im,lyrics,warnings,i)
        if not new:
            warnings.append(f'第 {i+1} 页未检测到标准双手结构，使用 Dolce 主旋律预览，请核对')
            new=parse123(text,i)
        elif lyrics:
            warnings.append(f'第 {i+1} 页剩余歌词需校对：'+''.join(lyrics))
        if not new:
            raise ValueError(f'第 {i+1} 页未识别到音符，请使用清晰的印刷数字简谱')
        bars.extend(new)
    return dict(version=1,title=first(r'^T:(.+)','未命名乐谱'),bpm=int(first(r'^Q:.*?=(\d+)','90')),
                key=first(r'^K:1=(\S+)','C'),meter=first(r'^M:(\d+/\d+)','4/4'),
                bars=bars,pages=pages,warnings=warnings)


def recognize(paths):
    if not ENGINE.is_file():
        raise RuntimeError('未找到 Dolce CLI，请先运行 setup.ps1')
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp)
        # Each source has a unique name when submitted by the desktop UI.
        process=subprocess.run([ENGINE,'omr',*paths,'--kind=jianpu','-f','123','-o',out],
            capture_output=True,timeout=180,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        files=[out/(p.stem+'.123') for p in paths]
        if process.returncode or not all(f.exists() for f in files):
            raise ValueError('Dolce 无法识别部分页面，请检查文件格式或分批重试')
        return assemble(paths,[f.read_text(encoding='utf8') for f in files])
