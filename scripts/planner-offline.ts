import type { Plugin } from "vite";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

export function plannerOffline():Plugin {
  return {
    name:"winext-planner-offline",
    apply:"build",
    generateBundle:{order:"post",handler(_,bundle){
      const html=bundle["index.html"];
      if(!html || html.type!=="asset") return;
      const files=new Set(["index.html","assets/forest-rain.mp3","assets/icons.svg","assets/mark.svg","app.webmanifest","app-icon-180.png","app-icon-192.png","app-icon-512.png"]);
      function include(name:string) {
        if(files.has(name)) return;
        files.add(name);
        const item=bundle[name];
        if(item?.type==="chunk") {
          item.imports.forEach(include);
          item.viteMetadata?.importedCss.forEach(include);
        }
      }
      for(const match of String(html.source).matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.(?:js|css))"/g)) include(match[1]);
      for(const asset of Object.values(bundle)){
        if(asset.type==="chunk" && /(?:\/achievements\/(?:RecordsView|CompanionsView)|\/views\/ProgressView|\/components\/sheets\/Inbox)\.tsx$/.test(asset.facadeModuleId?.replaceAll("\\","/") ?? "")) include(asset.fileName);
        if(asset.type==="asset" && asset.originalFileNames.some(p=>/(?:^|\/)assets\/(?:(?:audio|planner|goals|fonts|running|help|profile|progress|duels|achievements|challenge)\/|onboarding\/(?:brand|phone|code)\.webp$|(?:training-hero|iran-night|forest-lake|meditation-orb|mind-(?:orb|lake|sprout|mountains(?:-wide)?))\.webp$)/.test(p.replaceAll("\\","/")))) include(asset.fileName);
      }
      const manifest=JSON.stringify([...files].sort());
      const version=createHash("sha256").update(manifest).digest("hex").slice(0,16);
      const worker=readFileSync(new URL("./planner-offline-worker.js",import.meta.url),"utf8");
      this.emitFile({type:"asset",fileName:"planner-sw.js",source:worker
        .replace("/* planner-files */ []",manifest)
        .replace('/* planner-version */ "dev"',JSON.stringify(version))});
    }},
  };
}
