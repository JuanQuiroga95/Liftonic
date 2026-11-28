import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { TRAINING_HISTORY_SCHEMA } from '../src/lib/fit/training-schema.ts';
import { FITNESS_MIGRATIONS } from '../src/lib/fitness/migrations.ts';
import { planSesionSchema } from '../src/lib/fitness/sesiones.ts';

test('migration is repeatable; ownership, concurrent edits and offline retries protect session results', async()=>{
  const db=new PGlite();
  try {
    for(let n=0;n<2;n++)for(const sql of FITNESS_MIGRATIONS)await db.exec(sql);
    await db.exec(`INSERT INTO usuarios(id,nombre,usuario,password_hash,rol,producto) VALUES
      (1,'Profe A','a','x','profe_fit','fitness'),(2,'Profe B','b','x','profe_fit','fitness'),
      (3,'Alumno A','c','x','cliente_fit','fitness'),(4,'Alumno B','d','x','cliente_fit','fitness');
      INSERT INTO fit_profes(usuario_id) VALUES(1),(2);
      INSERT INTO fit_clientes(id,usuario_id,profe_id) VALUES(1,3,1),(2,4,2);
      INSERT INTO fit_ejercicios(id,nombre,nombre_normalizado,origen,profe_id) VALUES(1,'Sentadilla','sentadilla','profe',1),(2,'Press','press','profe',2);`);
    await db.exec(`ALTER TABLE usuarios ADD COLUMN liftonic_id UUID; ALTER TABLE fit_ejercicios ADD COLUMN liftonic_id UUID;
      UPDATE usuarios SET liftonic_id='00000000-0000-4000-8000-000000000003' WHERE id=3;
      CREATE TABLE workout_logs(id UUID DEFAULT gen_random_uuid(),student_id UUID,source_session_id INTEGER UNIQUE REFERENCES fit_sesiones(id) ON DELETE CASCADE,routine_title TEXT,day_name TEXT,performed_on DATE,comment TEXT,exercises JSONB);`);
    await db.exec(TRAINING_HISTORY_SCHEMA); await db.exec(TRAINING_HISTORY_SCHEMA);
    const plan=planSesionSchema.parse({titulo:'Piernas',bloques:[{tipo:'fuerza',ejercicios:[{ejercicio_id:1,series:[{reps_obj:'8',kg_obj:40}]}]}]});
    const create='SELECT fit_guardar_sesion_v2($1,$2,$3::date,NULL,$4::jsonb) AS id';
    await assert.rejects(db.query(create,[2,1,'2026-11-27',JSON.stringify(plan)]));
    await assert.rejects(db.query(create,[2,2,'2026-11-27',JSON.stringify(plan)]));
    const {rows:[session]}=await db.query<{id:number}>(create,[1,1,'2026-11-27',JSON.stringify(plan)]);
    const {rows:[detail]}=await db.query<{bloques:any[]}>('SELECT bloques FROM fit_sesiones_detalle WHERE id=$1',[session.id]);
    const serie=detail.bloques[0].ejercicios[0].series[0].id;
    const register='SELECT fit_registrar_entreno($1,$2,$3::timestamptz,$4::jsonb,$5::jsonb,$6::jsonb) AS estado';
    const actual=JSON.stringify([{serie_plan_id:serie,reps:8,kg:40,rir:2,hecha_at:'2026-11-27T12:00:00Z'}]);
    const args=[1,session.id,'2026-11-27T12:00:00Z',actual,'[]',null];
    await assert.rejects(db.query(register,[2,...args.slice(1)]));
    await db.query(register,args);
    await db.query(register,args);
    assert.equal((await db.query<{n:number}>('SELECT count(*)::int AS n FROM fit_series_real')).rows[0].n,1);
    await assert.rejects(db.query('SELECT fit_guardar_sesion_v2(1,1,$1::date,NULL,$2::jsonb,$3,1)',['2026-11-27',JSON.stringify(plan),session.id]));
    await assert.rejects(db.query(register,[1,session.id,'2026-11-27T12:00:00Z',JSON.stringify([{serie_plan_id:9999,reps:8,kg:40,hecha_at:'2026-11-27T12:00:00Z'}]),'[]',null]));
    assert.equal((await db.query<{n:number}>('SELECT count(*)::int AS n FROM fit_series_real')).rows[0].n,1);
    const done=[...args.slice(0,5),JSON.stringify({rpe_sesion:7,duracion_real_min:45,comentario:'Bien'})];
    assert.equal((await db.query<{estado:string}>(register,done)).rows[0].estado,'hecha');
    assert.equal((await db.query<{estado:string}>(register,done)).rows[0].estado,'cerrada');
    const history = await db.query<any>('SELECT * FROM workout_logs');
    assert.equal(history.rows.length,1,'offline retries must not duplicate native history');
    assert.equal(history.rows[0].student_id,'00000000-0000-4000-8000-000000000003');
    assert.equal(history.rows[0].exercises[0].sets[0].weight,40);
    assert.equal(history.rows[0].exercises[0].sets[0].rir,2);
    assert.equal(history.rows[0].exercises[0].sets[0].rpe,null,'do not invent RPE from RIR');
    await db.query("UPDATE fit_sesiones SET fecha='2026-11-28' WHERE id=$1",[session.id]);
    assert.equal((await db.query<any>('SELECT performed_on::text FROM workout_logs')).rows[0].performed_on,'2026-11-28');
  } finally {await db.close();}
});
