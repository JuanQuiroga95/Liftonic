// Isolated client smoke test: fixture APIs only, no credentials or application database.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
const dir=path.resolve('.artifacts/fitness-browser');fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(dir,'entry.tsx'),`import React from 'react';import{createRoot}from'react-dom/client';import HoyPanel from '../../src/components/fitness/HoyPanel';import '../../src/components/fitness/base.css';import '../../src/components/fitness/estilo.css';import '../../src/components/fitness/liftonic.css';createRoot(document.getElementById('root')!).render(<div className="fit-root" data-producto="fitness"><main className="fit-shell"><HoyPanel userId={7} onPerfil={()=>{}}/></main></div>);`);
await build({entryPoints:[path.join(dir,'entry.tsx')],outfile:path.join(dir,'app.js'),bundle:true,platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY':'""'},logLevel:'silent'});
const server=http.createServer((req,res)=>{const file=req.url==='/app.js'?'app.js':req.url==='/app.css'?'app.css':null;if(file){res.setHeader('Content-Type',file.endsWith('css')?'text/css':'text/javascript');res.end(fs.readFileSync(path.join(dir,file)));}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script></html>');}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const now=new Date();const date=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
 const posts=[];
 const session={id:91,cliente_id:7,titulo:'Piernas',objetivo:'Técnica controlada',fecha:date,hora:null,estado:'planificada',version:1,duracion_plan_min:30,bloques:[{id:1,tipo:'fuerza',nombre:'Fuerza',rondas:1,trabajo_seg:null,pausa_seg:null,ejercicios:[{id:12,ejercicio_id:3,nombre:'Sentadilla',descanso_seg:0,descanso_post_seg:0,tempo:'',notas_profe:'',series:[{id:101,tipo:'efectiva',reps_obj:'8',kg_obj:40,rir_obj:2,rpe_obj:null,pct_1rm:null}]}]}]};
 await page.route('**/api/fitness/**',async route=>{let body={};if(route.request().method()==='POST'){const p=route.request().postDataJSON();if(p.sesion_id){posts.push(p);body={estado:p.fin?'hecha':'guardada',logros:null};}}else body={sesion:session,ultimas:[],atrasada:null};await route.fulfill({json:body});});
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 await page.getByRole('button',{name:'Empezar',exact:false}).click();
 await page.getByRole('heading',{name:'Sentadilla',exact:true}).waitFor();
 await page.screenshot({path:path.join(dir,'student-mobile.png'),fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile horizontal overflow');
 const mark=page.locator('button.fit-check').first();await mark.click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fit-entreno:7:91')||'{}').series?.length===1);
 await page.reload();
 await page.getByRole('button',{name:'Continuar',exact:false}).first().click();
 await page.locator('button.fit-check-on').first().waitFor();
 assert.equal(await page.locator('button.fit-check-on').count(),1,'completed set survives reload');
 await expect.poll(()=>posts.some(p=>p.series?.[0]?.kg===40&&p.series?.[0]?.reps===8)).toBe(true);
 assert.deepEqual(errors,[]);
 console.log('PASS mobile session start, series recording, local persistence, resume, API payload and no horizontal overflow.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
