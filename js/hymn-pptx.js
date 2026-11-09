/**
 * CLC YA 歌詞投影片匯出：V4（2026-11-09）
 * - 不碰紙張 A4/A3/A2 及 WYSIWYG 編輯；此模組只讀 song 資料。
 * - PPTX 16:9；第一張「歌名＋歌詞」，後續僅歌詞；一個段落盡量佔一張。
 * - 全份歌詞統一字級，以最長原始歌詞行的可用寬度估計最大字級；可手動覆寫。
 * - 自訂背景為呼叫端裁成 16:9 的圖片資料網址；輸出文字保持 PowerPoint 可編輯。
 */
(function (root) {
  'use strict';
  const W = 13.333, H = 7.5, MARGIN_X = 0.86, TOP = 0.60, BOTTOM = 0.72;
  const FONT = 'Microsoft JhengHei';
  const WIDTH_SAFETY = 0.945;
  const MIN_FONT = 30, MAX_FONT = 78;
  const CJK = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/;
  const clean = v => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  const titleText = v => clean(v).replace(/^[【《〈<\[]\s*/, '').replace(/\s*[】》〉>\]]$/, '').trim();
  const hex = (s, fallback) => /^#?[0-9a-f]{6}$/i.test(String(s || '')) ? String(s).replace('#', '').toUpperCase() : fallback;
  function charEm(c) {
    if (CJK.test(c)) return 1;
    if (c === ' ') return .34;
    if (/[MW@%]/.test(c)) return .95;
    if (/[A-Z]/.test(c)) return .72;
    if (/[a-z0-9]/.test(c)) return /[ijlft]/.test(c) ? .39 : .60;
    if (/[.,;:'!|`]/.test(c)) return .33;
    return .61;
  }
  const textEm = v => [...String(v)].reduce((n,c)=>n+charEm(c),0);
  function wrapLine(input, pt, widthPt) {
    const maxEm = Math.max(1, widthPt * WIDTH_SAFETY / pt);
    const tokens = [];
    let word = '';
    const flush = () => { if (word) { tokens.push(word); word=''; } };
    for (const c of clean(input)) {
      if (CJK.test(c)) { flush(); tokens.push(c); }
      else if (/\s/.test(c)) { flush(); tokens.push(' '); }
      else word += c;
    }
    flush();
    const rows=[]; let row='',used=0;
    const put=()=>{if(row.trim())rows.push(row.trimEnd());row='';used=0;};
    for (const tok of tokens) {
      const em=textEm(tok);
      if(tok===' '){if(row){row+=' ';used+=em;}continue;}
      if(em>maxEm){
        if(row)put();
        for(const c of tok){const w=charEm(c);if(row&&used+w>maxEm)put();row+=c;used+=w;}
      } else {if(row&&used+em>maxEm)put();row+=tok;used+=em;}
    }
    put();
    return rows.length ? rows : [''];
  }
  const paperWidth = (W-2*MARGIN_X)*72;
  function recommendFont(song) {
    const lines=(song?.sections||[]).flatMap(s=>(s.lines||[]).map(clean)).filter(Boolean);
    if(!lines.length) return 52;
    // 歌詞原行優先保持完整：最長一行先估寬度。極長行至少保有 34pt，必要時自然換行。
    const longest=Math.max(...lines.map(textEm));
    const fit=Math.floor((paperWidth*WIDTH_SAFETY)/Math.max(1,longest));
    return Math.max(34,Math.min(70,fit));
  }
  function metrics(fontPt, countVisualRows, origCount) {
    return countVisualRows*fontPt*1.22 + Math.max(0,origCount-1)*4;
  }
  function titlePtFor(fontPt){return Math.max(23,Math.min(46,Math.round(fontPt*.77)));}
  function lineY(hasTitle,fontPt){return hasTitle?TOP + (titlePtFor(fontPt)*1.24)/72+.14:TOP;}
  function capacityY(hasTitle,fontPt){return (H-BOTTOM-lineY(hasTitle,fontPt))*72;}
  function fitChunk(lines,fontPt,hasTitle){
    const visual=lines.flatMap(l=>wrapLine(l,fontPt,paperWidth));
    return metrics(fontPt,visual.length,lines.length)<=capacityY(hasTitle,fontPt);
  }
  function slidesForSection(lines,fontPt,hasTitleInitially) {
    const slides=[]; let pos=0;
    while(pos<lines.length){
      const hasTitle=hasTitleInitially && slides.length===0;
      let best=0;
      for(let n=1;pos+n<=lines.length;n++){
        if(fitChunk(lines.slice(pos,pos+n),fontPt,hasTitle))best=n;
        else break;
      }
      if(best===0){
        // 超長單一原始行，按畫面可容納的折行數分割，仍保持全份統一字級。
        const segments=wrapLine(lines[pos],fontPt,paperWidth);
        const maxRows=Math.max(1,Math.floor(capacityY(hasTitle,fontPt)/(fontPt*1.22)));
        const first=segments.slice(0,maxRows);
        slides.push({original:[lines[pos]],lines:first,hasTitle});
        let rest=segments.slice(maxRows);
        while(rest.length){const count=Math.max(1,Math.floor(capacityY(false,fontPt)/(fontPt*1.22)));slides.push({original:[],lines:rest.splice(0,count),hasTitle:false});}
        pos++;
        continue;
      }
      // 避免 4+1 這類孤立最後一行；若能調整，優先均衡成 3+2。
      const remaining=lines.length-pos-best;
      if(remaining===1 && best>=3 && fitChunk(lines.slice(pos,pos+best-1),fontPt,hasTitle))best--;
      const group=lines.slice(pos,pos+best);
      slides.push({original:group,lines:group.flatMap(l=>wrapLine(l,fontPt,paperWidth)),hasTitle});
      pos+=best;
    }
    return slides;
  }
  function plan(song,opts={}){
    const title=titleText(song?.title), fontPt=opts.fontPt===undefined||opts.fontPt===null||opts.autoFont!==false
      ?recommendFont(song):Math.max(MIN_FONT,Math.min(80,Number(opts.fontPt)||52));
    const slides=[];
    for(const sec of song?.sections||[]){
      const lines=(sec.lines||[]).map(clean).filter(Boolean);
      if(!lines.length)continue;
      const pieces=slidesForSection(lines,fontPt,slides.length===0&&!!title);
      pieces.forEach((piece,i)=>slides.push({
        kind:'lyrics', label:clean(sec.label), lines:piece.lines,
        sourceLines:piece.original, showTitle:piece.hasTitle && slides.length===0,
        title:piece.hasTitle&&slides.length===0?title:'',fontPt,
        y:lineY(piece.hasTitle&&slides.length===0,fontPt),
        x:MARGIN_X,w:W-2*MARGIN_X,h:H-BOTTOM-lineY(piece.hasTitle&&slides.length===0,fontPt)
      }));
    }
    return {title,fontPt,slides};
  }
  function build(song,opts={},PptxGenJS){
    const p=plan(song,opts);
    if(!p.slides.length)throw new Error('目前沒有可輸出的歌詞。');
    const pptx=new PptxGenJS();pptx.layout='LAYOUT_WIDE';pptx.title=p.title||'歌詞';pptx.author='';pptx.subject='詩歌歌詞投影片';
    const mode=opts.mode||'dark';
    const background=hex(opts.background,mode==='light'?'FFFFFF':'0A0C10');
    const foreground=hex(opts.textColor,mode==='light'?'111111':'FFFFFF');
    const accent=hex(opts.titleColor,mode==='light'?'4C915A':'7FD6DF');
    for(const s of p.slides){
      const slide=pptx.addSlide();
      slide.background={color:background};
      if(mode==='image'&&opts.backgroundData){
        // 呼叫端先裁切為 16:9，再放滿整張投影片。
        slide.addImage({data:opts.backgroundData,x:0,y:0,w:W,h:H});
        const mask=Math.min(.75,Math.max(0,Number(opts.overlay)||0));
        if(mask>0)slide.addShape(pptx.ShapeType.rect,{x:0,y:0,w:W,h:H,rectRadius:0,fill:{color:foreground==='111111'?'FFFFFF':'000000',transparency:Math.round((1-mask)*100)},line:{color:'000000',transparency:100}});
      }
      if(s.showTitle){
        slide.addText(p.title,{
          x:MARGIN_X,y:TOP,w:W-2*MARGIN_X,h:(titlePtFor(p.fontPt)*1.25)/72,
          margin:0,fontFace:FONT,fontSize:titlePtFor(p.fontPt),bold:true,color:accent,
          align:'center',valign:'top',fit:'none',wrap:false,breakLine:false,lang:'zh-TW'
        });
      }
      slide.addText(s.lines.join('\n'),{
        x:s.x,y:s.y,w:s.w,h:s.h,margin:0,fontFace:FONT,fontSize:p.fontPt,bold:true,color:foreground,
        align:'center',valign:'top',fit:'none',wrap:false,lineSpacingMultiple:1.2,paraSpaceAfterPt:0,lang:'zh-TW'
      });
    }
    return {pptx,plan:p};
  }
  const fileNameOf=title=>(String(title||'歌詞').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'').trim()||'歌詞')+'.pptx';
  async function download(song,opts={}){
    if(typeof root.PptxGenJS!=='function')throw new Error('PPTX 套件尚未載入，請確認網路後重新整理。');
    const result=build(song,opts,root.PptxGenJS);
    const name=fileNameOf(result.plan.title);
    await result.pptx.writeFile({fileName:name});
    return {slides:result.plan.slides.length,fileName:name};
  }
  const api={plan,build,download,recommendFont,wrapLine,fileNameOf,
    constants:{SLIDE_W:W,SLIDE_H:H,FONT,MAX_PT:MAX_FONT,MIN_PT:MIN_FONT,MAX_LINES:4}};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.HymnPptx=api;
})(typeof window!=='undefined'?window:globalThis);
