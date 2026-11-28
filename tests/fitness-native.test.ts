import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {PGlite} from '@electric-sql/pglite';
import {clienteSchema} from '../src/lib/fitness/validacion';
import {attendanceSummary} from '../src/lib/fit/progress';
import {parseComidas} from '../src/lib/fit/nutrition';

test('existing accounts can save without birth date, new password or uploaded avatar',()=>{
  const parsed=clienteSchema.parse({nombre:'Alumno',usuario:'alumno',password:'',fecha_nac:null,foto_url:'https://example.com/avatar.png'});
  assert.equal(parsed.password,undefined);assert.equal(parsed.fecha_nac,null);
  assert.equal(clienteSchema.parse({nombre:'Alumno',usuario:'alumno'}).fecha_nac,null);
});
test('native attendance deduplicates dates and counts consecutive weeks, not sessions divided by three',()=>{
  const summary=attendanceSummary(['2026-11-16','2026-11-16','2026-11-24'],4,'2026-11-28');
  assert.equal(summary.trainedDays,2);assert.equal(summary.streak,2);assert.equal(summary.compliance,50);
});
test('shopping ingredients survive saving a native nutrition plan',()=>{
  const meals=parseComidas([{momento:'almuerzo',titulo:'Arroz',ingredientes:[{nombre:'Arroz',cantidad:100,unidad:'g'}]}]);
  assert.deepEqual(meals?.[0].ingredientes,[{nombre:'Arroz',cantidad:100,unidad:'g'}]);
});
test('native account update saves name and login, preserves password, rejects duplicates and another professor student',async()=>{
  const db=new PGlite();
  const prof='00000000-0000-4000-8000-000000000001', student='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003';
  try {
    await db.exec(`CREATE TABLE users(id UUID PRIMARY KEY,name TEXT,username TEXT,password_hash TEXT,professor_id UUID,role TEXT);`);
    await db.query(`INSERT INTO users VALUES($1,'Alumno','alumno','original',$2,'ALUMNO'),($3,'Otro','ocupado','other',NULL,'ALUMNO')`,[student,prof,other]);
    const code=ts.transpileModule(fs.readFileSync('src/app/api/profesor/students/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const mod={exports:{} as {PUT:(r:Request)=>Promise<Response>}};
    new Function('require','module','exports',code)((id:string)=>{
      if(id==='next/server')return {NextResponse:{json:(body:any,options:any)=>new Response(JSON.stringify(body),{status:options?.status||200})}};
      if(id==='next-auth/next')return {getServerSession:async()=>({user:{id:prof,role:'PROFESSOR'}})};
      if(id==='@/lib/db')return {query:(sql:string,args:any[])=>db.query(sql,args)};
      if(id==='bcrypt')return {default:{hash:async()=>{throw new Error('Blank password must not be hashed');}}};
      return {};
    },mod,mod.exports);
    const save=(id:string,username:string)=>mod.exports.PUT(new Request('https://test/api/profesor/students',{method:'PUT',body:JSON.stringify({id,name:'Corregido',username,password:''})}));
    assert.equal((await save(student,'nuevo')).status,200);
    const saved=(await db.query<any>('SELECT * FROM users WHERE id=$1',[student])).rows[0];
    assert.equal(saved.name,'Corregido');assert.equal(saved.username,'nuevo');assert.equal(saved.password_hash,'original');
    assert.equal((await save(student,'ocupado')).status,409);
    assert.equal((await save(other,'intruso')).status,404);
  } finally {await db.close();}
});
