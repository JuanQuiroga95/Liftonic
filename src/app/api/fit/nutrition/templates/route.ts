import {NextResponse} from 'next/server';
import {query} from '@/lib/db';
import {fitUser,fitErrorResponse,FitError,numIn} from '@/lib/fit/access';
import {parseComidas} from '@/lib/fit/nutrition';

export async function GET(){try{
  const u=await fitUser();if(u.role!=='PROFESSOR')throw new FitError('No autorizado',403);
  const {rows}=await query('SELECT id,name,data FROM nutrition_templates WHERE professor_id=$1 ORDER BY name',[u.id]);
  return NextResponse.json({templates:rows});
}catch(e){return fitErrorResponse(e);}}
export async function POST(request:Request){try{
  const u=await fitUser();if(u.role!=='PROFESSOR')throw new FitError('No autorizado',403);
  const body=await request.json();const name=String(body.name||'').trim().slice(0,150);
  if(!name)throw new FitError('Ingresá un nombre para la plantilla');
  const d=body.data||{};const comidas=parseComidas(d.comidas);
  if(!comidas)throw new FitError('Revisá las comidas');
  const goals=(g:any)=>({kcal_obj:numIn(g?.kcal_obj,0,8000,'Calorías'),prot_g:numIn(g?.prot_g,0,600,'Proteínas'),carb_g:numIn(g?.carb_g,0,1200,'Carbohidratos'),grasa_g:numIn(g?.grasa_g,0,400,'Grasas')});
  const data={...goals(d),obj_entreno:d.obj_entreno?goals(d.obj_entreno):null,guia:String(d.guia||'').slice(0,5000),comidas};
  const {rows}=await query('INSERT INTO nutrition_templates(professor_id,name,data) VALUES($1,$2,$3) RETURNING id,name,data',[u.id,name,JSON.stringify(data)]);
  return NextResponse.json({template:rows[0]},{status:201});
}catch(e){return fitErrorResponse(e);}}
export async function DELETE(request:Request){try{
  const u=await fitUser();if(u.role!=='PROFESSOR')throw new FitError('No autorizado',403);
  const id=Number(new URL(request.url).searchParams.get('id'));
  if(!Number.isSafeInteger(id)||id<1)throw new FitError('Plantilla inválida');
  await query('DELETE FROM nutrition_templates WHERE id=$1 AND professor_id=$2',[id,u.id]);
  return NextResponse.json({ok:true});
}catch(e){return fitErrorResponse(e);}}
