// Serve a single production bundle in memory so the browser can reload between sessions
// without sharing module state or starting a backend.
import { build } from 'vite';
import { createServer } from 'node:http';
import react from '@vitejs/plugin-react';

export async function startClient() {
  const { output } = await build({
    root:'client', configFile:false, envFile:false, plugins:[react()], publicDir:false,
    logLevel:'error', build:{write:false, minify:false},
  });
  const assets = new Map(output.map(file=>['/'+file.fileName, file.code ?? file.source]));
  const types={js:'text/javascript',html:'text/html',css:'text/css',woff2:'font/woff2',woff:'font/woff'};
  const server = createServer((req,res)=>{
    const path = new URL(req.url,'http://127.0.0.1').pathname;
    if(req.method!=='GET' || path.startsWith('/api/')){res.writeHead(404);res.end();return;}
    const file=assets.has(path)?path:'/index.html';
    res.writeHead(200,{'Content-Type':types[file.split('.').pop()]||'application/octet-stream'});
    res.end(assets.get(file));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {baseURL:'http://127.0.0.1:'+server.address().port+'/',close:()=>server.close()};
}
