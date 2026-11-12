/**
 * CLC YA 歌詞投影片匯出 V5 — 保留 V4 API。
 * 16:9、第一頁【歌名】+歌詞、後續只有歌詞、全份同字級。
 * 自動字級以可用寬度為主；行距由 1.15 起可調，超出安全高度時自動分頁。
 * V6：planSet() 可合併多首（全份同字級、每首首頁各自顯示歌名）。
 * 中文微軟正黑體、英文 Arial，以獨立文字 runs 匯出（可編輯）。
 */
(function (root) {
  'use strict';
  const W = 13.333, H = 7.5, MARGIN_X = 0.86, TOP = 0.60, BOTTOM = 0.72;
  const FONT = 'Microsoft JhengHei', LATIN_FONT = 'Arial';
  const WIDTH_SAFETY = 0.935, HEIGHT_SAFETY_PT = 8;
  const MIN_FONT = 28, MAX_FONT = 80, DEFAULT_SPACING = 1.15;
  const CJK = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/;
  const clean = v => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  const unbox = v => clean(v).replace(/^[【《〈<\[]+\s*/, '').replace(/\s*[】》〉>\]]+$/, '').trim();
  const showTitle = v => { const name=unbox(v); return name ? `【${name}】` : ''; };
  const clampSpacing = v => Math.max(0.9, Math.min(2.2, Number(v) || DEFAULT_SPACING));
  const hex = (s, fallback) => /^#?[0-9a-f]{6}$/i.test(String(s || '')) ? String(s).replace('#', '').toUpperCase() : fallback;
  function charEm(c) {
    if (CJK.test(c)) return 1;
    if (c === ' ') return .34;
    if (/[MW@%]/.test(c)) return .94;
    if (/[A-Z]/.test(c)) return .73;
    if (/[a-z0-9]/.test(c)) return /[ijlft]/.test(c) ? .38 : .60;
    if (/[.,;:'!|`]/.test(c)) return .34;
    return .63;
  }
  const textEm = v => [...String(v)].reduce((n,c)=>n+charEm(c),0);
  const usableWidthPt = (W-2*MARGIN_X)*72;
  function wrapLine(input, pt, widthPt = usableWidthPt) {
    const maxEm=Math.max(1,widthPt*WIDTH_SAFETY/pt), tokens=[];
    let word='';
    const flush=()=>{if(word){tokens.push(word);word='';}};
    for(const c of clean(input)){
      if(CJK.test(c)){flush();tokens.push(c);}
      else if(/\s/.test(c)){flush();tokens.push(' ');}
      else word+=c;
    }
    flush();
    const rows=[];let row='',used=0;
    const put=()=>{if(row.trim())rows.push(row.trimEnd());row='';used=0;};
    for(const tok of tokens){
      const em=textEm(tok);
      if(tok===' '){if(row){row+=' ';used+=em;}continue;}
      if(em>maxEm){
        if(row)put();
        for(const c of tok){const w=charEm(c);if(row&&used+w>maxEm)put();row+=c;used+=w;}
      }else{if(row&&used+em>maxEm)put();row+=tok;used+=em;}
    }
    put();return rows.length?rows:[''];
  }
  function recommendFont(song) {
    const lyricLines=(song?.sections||[]).flatMap(s=>(s.lines||[]).map(clean)).filter(Boolean);
    const title=showTitle(song?.title);
    const lines=title?[...lyricLines,title]:lyricLines;
    if(!lines.length)return 52;
    const width=Math.max(...lines.map(textEm),1);
    const fit=Math.floor(usableWidthPt*WIDTH_SAFETY/width);
    return Math.max(30,Math.min(74,fit));
  }
  const rowStep=(fontPt,spacing)=>fontPt*spacing;
  const titleGap=0.10; // inch
  const lyricTop=(hasTitle,fontPt,spacing)=>hasTitle?TOP+(rowStep(fontPt,spacing)/72)+titleGap:TOP;
  const capacity=(hasTitle,fontPt,spacing)=>(H-BOTTOM-lyricTop(hasTitle,fontPt,spacing))*72-HEIGHT_SAFETY_PT;
  function fitChunk(lines,fontPt,hasTitle,spacing){
    const count=lines.reduce((n,l)=>n+wrapLine(l,fontPt).length,0);
    return count*rowStep(fontPt,spacing)<=capacity(hasTitle,fontPt,spacing);
  }
  function slidesForSection(lines,fontPt,firstTitle,spacing){
    const slides=[];let at=0;
    while(at<lines.length){
      const title=firstTitle&&slides.length===0;
      let best=0;
      for(let n=1;at+n<=lines.length;n++){
        if(fitChunk(lines.slice(at,at+n),fontPt,title,spacing))best=n;
        else break;
      }
      if(best===0){
        // 一行極長：在安全寬度下拆成多行，若高度不夠再拆到下一張。
        const visual=wrapLine(lines[at],fontPt);
        let first=true;
        while(visual.length){
          const hasTitle=title&&first;
          const maxRows=Math.max(1,Math.floor(capacity(hasTitle,fontPt,spacing)/rowStep(fontPt,spacing)));
          slides.push({original:first?[lines[at]]:[],lines:visual.splice(0,maxRows),hasTitle});
          first=false;
        }
        at++;
        continue;
      }
      if(lines.length-at-best===1&&best>=3&&fitChunk(lines.slice(at,at+best-1),fontPt,title,spacing))best--;
      const group=lines.slice(at,at+best);
      slides.push({original:group,lines:group.flatMap(l=>wrapLine(l,fontPt)),hasTitle:title});
      at+=best;
    }
    return slides;
  }
  function plan(song,opts={}){
    const title=showTitle(song?.title);
    const fontPt=opts.autoFont===false ? Math.max(MIN_FONT,Math.min(MAX_FONT,Number(opts.fontPt)||52)) : recommendFont(song);
    const lineSpacing=clampSpacing(opts.lineSpacing);
    const slides=[];
    for(const sec of song?.sections||[]){
      const lines=(sec.lines||[]).map(clean).filter(Boolean);
      if(!lines.length)continue;
      const pieces=slidesForSection(lines,fontPt,slides.length===0&&!!title,lineSpacing);
      pieces.forEach(piece=>{
        const show=piece.hasTitle&&slides.length===0;
        const y=lyricTop(show,fontPt,lineSpacing);
        slides.push({kind:'lyrics',label:clean(sec.label),lines:piece.lines,sourceLines:piece.original,
          showTitle:show,title:show?title:'',fontPt,lineSpacing,y,
          x:MARGIN_X,w:W-2*MARGIN_X,h:H-BOTTOM-y});
      });
    }
    return {title,baseTitle:unbox(song?.title),fontPt,lineSpacing,slides};
  }
  // 多首合併（最多 3 首）：全份同字級，每首第一頁各自顯示【歌名】。只有 1 首時與 plan() 完全相同。
  function recommendFontSet(songs){
    const list=(songs||[]).filter(Boolean);
    return list.length?Math.min(...list.map(recommendFont)):52;
  }
  function planSet(songs,opts={}){
    const list=(Array.isArray(songs)?songs:[songs]).filter(Boolean);
    if(list.length<=1)return plan(list[0],opts);
    const fontPt=opts.autoFont===false?opts.fontPt:recommendFontSet(list);
    const parts=list.map(song=>plan(song,{...opts,autoFont:false,fontPt}));
    return {title:parts[0].title,baseTitle:parts.map(x=>x.baseTitle).filter(Boolean).join('＋'),
      fontPt:parts[0].fontPt,lineSpacing:parts[0].lineSpacing,slides:parts.flatMap((x,k)=>x.slides.map(s=>({...s,song:k})))};
  }
  function textRuns(value,fontPt,color){
    const runs=[];let text='',font='';
    const flush=()=>{if(text){runs.push({text,options:{fontFace:font,fontSize:fontPt,bold:true,color,lang:font===LATIN_FONT?'en-US':'zh-TW'}});text='';}};
    for(const c of String(value)){
      const next=CJK.test(c)?FONT:LATIN_FONT;
      if(next!==font){flush();font=next;}
      text+=c;
    }
    flush();return runs;
  }
  function build(song,opts={},PptxGenJS){
    const p=Array.isArray(song)?planSet(song,opts):plan(song,opts);
    if(!p.slides.length)throw new Error('目前沒有可輸出的歌詞。');
    const pptx=new PptxGenJS();pptx.layout='LAYOUT_WIDE';pptx.title=p.baseTitle||'歌詞';pptx.author='';pptx.subject='詩歌歌詞投影片';
    const mode=opts.mode||'dark';
    const background=hex(opts.background,mode==='light'?'FFFFFF':'0A0C10');
    const foreground=hex(opts.textColor,mode==='light'?'111111':'FFFFFF');
    const accent=hex(opts.titleColor,mode==='light'?'4C915A':'7FD6DF');
    const step=p.fontPt*p.lineSpacing/72;
    // opts.order：使用者在縮圖拖曳後的投影片順序（索引排列）；無效時維持原順序。
    const n=p.slides.length, ord=opts.order;
    const ordered=Array.isArray(ord)&&ord.length===n&&new Set(ord).size===n&&ord.every(i=>Number.isInteger(i)&&i>=0&&i<n)?ord.map(i=>p.slides[i]):p.slides;
    for(const s of ordered){
      const slide=pptx.addSlide();slide.background={color:background};
      if(mode==='image'&&opts.backgroundData){
        slide.addImage({data:opts.backgroundData,x:0,y:0,w:W,h:H});
        const mask=Math.min(.75,Math.max(0,Number(opts.overlay)||0));
        if(mask>0)slide.addShape(pptx.ShapeType.rect,{x:0,y:0,w:W,h:H,rectRadius:0,fill:{color:foreground==='111111'?'FFFFFF':'000000',transparency:Math.round((1-mask)*100)},line:{color:'000000',transparency:100}});
      }
      if(s.showTitle)slide.addText(textRuns(s.title||p.title,p.fontPt,accent),{
        x:MARGIN_X,y:TOP,w:W-2*MARGIN_X,h:step,margin:0,fontFace:FONT,fontSize:p.fontPt,bold:true,color:accent,
        align:'center',valign:'top',fit:'none',wrap:false,lang:'zh-TW',breakLine:false
      });
      s.lines.forEach((line,i)=>slide.addText(textRuns(line,p.fontPt,foreground),{
        x:s.x,y:s.y+i*step,w:s.w,h:step,margin:0,fontFace:FONT,fontSize:p.fontPt,bold:true,color:foreground,
        align:'center',valign:'top',fit:'none',wrap:false,lang:'zh-TW'
      }));
    }
    return {pptx,plan:p};
  }
  const fileNameOf=title=>(unbox(title)||'歌詞').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'').trim()+'.pptx';
  async function download(song,opts={}){
    if(typeof root.PptxGenJS!=='function')throw new Error('PPTX 套件尚未載入，請確認網路後重新整理。');
    const result=build(song,opts,root.PptxGenJS);
    const name=fileNameOf(result.plan.baseTitle);
    await result.pptx.writeFile({fileName:name});
    return {slides:result.plan.slides.length,fileName:name};
  }
  const api={plan,planSet,build,download,recommendFont,recommendFontSet,wrapLine,fileNameOf,
    constants:{SLIDE_W:W,SLIDE_H:H,FONT,LATIN_FONT,MAX_PT:MAX_FONT,MIN_PT:MIN_FONT,MAX_LINES:4,DEFAULT_SPACING}};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.HymnPptx=api;
})(typeof window!=='undefined'?window:globalThis);
