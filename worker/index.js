const cors = (origin, env) => ({
 "Access-Control-Allow-Origin": env.SITE_ORIGIN || origin || "*",
 "Access-Control-Allow-Headers": "Content-Type, Authorization",
 "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
 "Vary": "Origin"
});
async function sign(payload, secret) {
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const bytes=new TextEncoder().encode(payload);
 const sig=await crypto.subtle.sign("HMAC",key,bytes);
 return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
async function valid(token,env){if(!token)return false;let [p,s]=token.split(".");if(!p||!s)return false;try{if(await sign(p,env.SESSION_SECRET)!==s)return false;let data=JSON.parse(atob(p.replace(/-/g,"+").replace(/_/g,"/")));return data.exp>Date.now()}catch{return false}}
const enc=s=>btoa(unescape(encodeURIComponent(s)));
async function gh(env,path,options={}){let r=await fetch("https://api.github.com"+path,{...options,headers:{"Authorization":"Bearer "+env.GITHUB_TOKEN,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"romario-mi-amor",...(options.headers||{})}});let j=await r.json();if(!r.ok)throw new Error(j.message||"GitHub API error");return j}
async function getFile(env,path){try{return await gh(env,`/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${path}?ref=${env.GITHUB_BRANCH||"main"}`)}catch(e){if(String(e.message).includes("Not Found"))return null;throw e}}
async function putFile(env,path,content,message,binary=false){let old=await getFile(env,path);return gh(env,`/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${path}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({message,content:binary?content:enc(content),branch:env.GITHUB_BRANCH||"main",...(old?{sha:old.sha}:{})})})}
async function readContent(env){let f=await getFile(env,"site/content.json");if(!f)return {};return JSON.parse(decodeURIComponent(escape(atob(f.content.replace(/\n/g,"")))))}
function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json",...headers}})}
export default {async fetch(req,env){
 const origin=req.headers.get("Origin")||"";
 if(req.method==="OPTIONS")return new Response(null,{headers:cors(origin,env)});
 const headers=cors(origin,env);const url=new URL(req.url);
 try{
  if(url.pathname==="/api/login"&&req.method==="POST"){let {password}=await req.json();if(!password||password!==env.ADMIN_PASSWORD)return json({error:"Acceso denegado"},401,headers);let p=btoa(JSON.stringify({exp:Date.now()+8*60*60*1000})).replace(/=/g,"");let token=p+"."+await sign(p,env.SESSION_SECRET);return json({token},200,headers)}
  if(!url.pathname.startsWith("/api/"))return new Response("Not found",{status:404});
  let token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");if(!await valid(token,env))return json({error:"Sesión no válida. Vuelve a entrar."},401,headers);
  if(req.method!=="POST")return json({error:"Método no permitido"},405,headers);
  if(url.pathname==="/api/get")return json({content:await readContent(env)},200,headers);
  if(url.pathname==="/api/upload"){let b=await req.json();if(!["dailyAudio","music","photos","surpriseAudio"].includes(b.kind))return json({error:"Tipo no permitido"},400,headers);if(!b.base64||b.base64.length>12000000)return json({error:"Archivo demasiado grande (máximo aproximado 9 MB)"},413,headers);let safe=(b.filename||"archivo").replace(/[^a-zA-Z0-9._-]/g,"_");let path=`site/uploads/${Date.now()}-${safe}`;await putFile(env,path,b.base64,`Add media ${safe}`,true);let content=await readContent(env);let assetUrl=`uploads/${path.split("/").pop()}`;if(b.kind==="dailyAudio"||b.kind==="surpriseAudio")content[b.kind]=assetUrl;else if(b.kind==="music"){content.music=content.music||[];content.music.push({name:b.name||safe,url:assetUrl})}else{content.photos=content.photos||[];content.photos.push({caption:b.caption||"",url:assetUrl})}await putFile(env,"site/content.json",JSON.stringify(content,null,2),"Update romantic page content");return json({content},200,headers)}
  if(url.pathname==="/api/save"){let content=await req.json();delete content.__proto__;await putFile(env,"site/content.json",JSON.stringify(content,null,2),"Update romantic page content");return json({content},200,headers)}
  return json({error:"Ruta no encontrada"},404,headers)
 }catch(e){return json({error:e.message||"Error interno"},500,headers)}
}};
