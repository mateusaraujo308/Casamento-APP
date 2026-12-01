import fs from 'node:fs/promises';
const assets=Object.fromEntries(await Promise.all(Object.entries({page:'index.html',style:'style.css',client:'client.mjs',config:'worker/config.mjs'}).map(async ([key,path])=>[key,await fs.readFile(path,'utf8')])));
const entry=(await fs.readFile('worker/server.mjs','utf8')).replace(/import [{] page, style, client, config [}] from '[^']+';/,'const { page, style, client, config } = '+JSON.stringify(assets)+';');
await fs.mkdir('dist/server',{recursive:true});
await fs.mkdir('dist/.openai',{recursive:true});
await fs.copyFile('worker/config.mjs','dist/server/config.mjs');
await fs.copyFile('worker/auth.mjs','dist/server/auth.mjs');
await fs.writeFile('dist/server/index.js',entry);
await fs.copyFile('.openai/hosting.json','dist/.openai/hosting.json');

