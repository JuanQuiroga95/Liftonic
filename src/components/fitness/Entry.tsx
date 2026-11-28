'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
export default function Entry(){
  const path=usePathname();
  if(path.includes('/fitness')||(!path.startsWith('/dashboard/alumno')&&!path.startsWith('/dashboard/profesor')))return null;
  const professor=path.startsWith('/dashboard/profesor');
  return <aside style={{padding:'12px 20px',background:'#18120c',borderBottom:'1px solid #794719',textAlign:'center'}}><Link style={{color:'#ffad66',fontWeight:700}} href={`/dashboard/${professor?'profesor':'alumno'}/fitness`}>{professor?'Abrir planificación, evaluaciones y seguimiento':'Abrir mi entrenamiento y seguimiento'} →</Link></aside>;
}
