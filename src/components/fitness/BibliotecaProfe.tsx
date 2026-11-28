'use client'
import { useState } from 'react'
import BibliotecaPanel from './BibliotecaPanel'
import BibliotecaGifPanel from './BibliotecaGifPanel'
import PlantillasBiblioteca from './PlantillasBiblioteca'
import ProgramasProfe from './ProgramasProfe'

export default function BibliotecaProfe() {
  const [tab, setTab] = useState('Ejercicios y videos')
  return <><nav className="fit-tabs" aria-label="Biblioteca del profe">{['Ejercicios y videos', 'Biblioteca de imágenes', 'Rutinas maestras', 'Programas por fases', 'Planes nutricionales'].map(t => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</nav>
    {tab === 'Ejercicios y videos' ? <BibliotecaPanel /> : tab === 'Biblioteca de imágenes' ? <BibliotecaGifPanel /> : tab === 'Programas por fases' ? <ProgramasProfe /> : <PlantillasBiblioteca key={tab} nutricion={tab === 'Planes nutricionales'} />}
  </>
}
