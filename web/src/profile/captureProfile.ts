import arabicFont from "../assets/fonts/vazirmatn-arabic.woff2?url";
import latinFont from "../assets/fonts/vazirmatn-latin.woff2?url";

const svgNS = "http://www.w3.org/2000/svg";
const renderedProperties = [
  "display","position","top","right","bottom","left","z-index","isolation","box-sizing","width","height","min-width","min-height","max-width","max-height",
  "margin","padding","border","border-radius","border-image","background","box-shadow","opacity","overflow","object-fit","object-position",
  "font-family","font-size","font-weight","font-style","line-height","color","text-align","text-shadow","text-decoration","white-space","direction","unicode-bidi",
  "grid-template-columns","grid-template-rows","grid-column","grid-row","flex","flex-direction","flex-wrap","align-items","align-self","align-content",
  "justify-content","justify-self","justify-items","gap","transform","clip-path","fill","stroke","stroke-width","vertical-align","appearance","color-scheme",
];

function download(blob:Blob, extension:string) {
  const url=URL.createObjectURL(blob), a=document.createElement("a");
  a.href=url; a.download="WINEXT-profile."+extension; document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export async function captureProfile(frame:HTMLElement) {
  if (window.WinextInvite?.captureProfile) {window.WinextInvite.captureProfile();return;}
  await document.fonts.ready;
  const resources=new Map<string,Promise<string>>();
  function inline(url:string) {
    if(url.startsWith("data:")) return Promise.resolve(url);
    const href=new URL(url,location.href);
    if(href.origin!==location.origin) throw Error("external profile asset");
    let pending=resources.get(href.href);
    if(!pending){
      pending=fetch(href,{cache:"force-cache",signal:AbortSignal.timeout(8000)}).then(async response=>{
        if(!response.ok) throw Error("missing profile asset");
        const blob=await response.blob();
        return new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(blob);});
      });
      resources.set(href.href,pending);
    }
    return pending;
  }
  async function copyStyle(target:HTMLElement|SVGElement, style:CSSStyleDeclaration) {
    await Promise.all(renderedProperties.map(async key=>{
      let value=style.getPropertyValue(key);
      for(const match of value.matchAll(/url\(["']?([^)"']+)["']?\)/g)) value=value.replace(match[0],'url("'+await inline(match[1])+'")');
      target.style.setProperty(key,value);
    }));
  }
  // Serialize only the account panel. Include live field values and the local artwork for an offline image.
  async function copy(source:Element):Promise<Element> {
    const target=source.cloneNode(false) as HTMLElement|SVGElement;
    await copyStyle(target,getComputedStyle(source));
    if(source instanceof HTMLImageElement) {target.setAttribute("src",await inline(source.currentSrc||source.src));target.removeAttribute("srcset");}
    if(source instanceof HTMLInputElement) target.setAttribute("value",source.value);
    if(source instanceof HTMLOptionElement) target.toggleAttribute("selected",source.selected);
    if(source instanceof SVGSVGElement) {
      const id=source.querySelector("use")?.getAttribute("href")?.slice(1);
      const symbol=id && document.getElementById(id);
      if(symbol){target.setAttribute("viewBox",symbol.getAttribute("viewBox")||"0 0 24 24");for(const child of symbol.childNodes)target.append(child.cloneNode(true));return target;}
    }
    const before=getComputedStyle(source,"::before");
    if (source instanceof HTMLElement && before.content==='""' && before.display!=="none") {
      const rim=document.createElement("span");await copyStyle(rim,before);target.append(rim);
    }
    const children=await Promise.all(Array.from(source.childNodes, node=>node instanceof Element?copy(node):node.cloneNode(true)));
    target.append(...children);
    return target;
  }
  const [panel,arabic,latin]=await Promise.all([copy(frame),inline(arabicFont),inline(latinFont)]);
  const bounds=frame.getBoundingClientRect(),width=Math.ceil(bounds.width),height=Math.ceil(bounds.height);
  Object.assign((panel as HTMLElement).style,{position:"relative",width:width+"px",height:height+"px",margin:"0"});
  const svg=document.createElementNS(svgNS,"svg"); svg.setAttribute("width",String(width)); svg.setAttribute("height",String(height));
  const content=document.createElementNS(svgNS,"foreignObject");content.setAttribute("width","100%");content.setAttribute("height","100%");
  const wrapper=document.createElement("div"),style=document.createElement("style");
  style.textContent="@font-face{font-family:Vazirmatn;src:url("+latin+");font-weight:400 900}@font-face{font-family:Vazirmatn;src:url("+arabic+");font-weight:400 900;unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC}";
  wrapper.append(style,panel);content.append(wrapper);svg.append(content);
  const xml=new XMLSerializer().serializeToString(svg), img=new Image();
  img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(xml);
  await img.decode();
  const scale=Math.min(2,devicePixelRatio||1),canvas=document.createElement("canvas");
  canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("canvas unavailable");
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  try {
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error()),"image/png"));
    download(blob,"png");
  } catch {
    // Browsers that restrict exporting foreignObject still render the self-contained original.
    download(new Blob([xml],{type:"image/svg+xml"}),"svg");
  }
}
