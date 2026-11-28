import { test } from 'node:test'
import assert from 'node:assert/strict'
import { miniaturaDe } from './miniatura.ts'

test('video subido: cuadro del arranque', () => {
  assert.deepEqual(miniaturaDe('https://r2.dev/a.mp4', 'UPLOAD'), { tipo: 'video', src: 'https://r2.dev/a.mp4#t=0.5' })
})

test('YouTube: miniatura de la plataforma', () => {
  const esperado = { tipo: 'imagen', src: 'https://img.youtube.com/vi/dQw4w9WgXcQ/mqdefault.jpg' }
  assert.deepEqual(miniaturaDe('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'LINK'), esperado)
  assert.deepEqual(miniaturaDe('https://youtu.be/dQw4w9WgXcQ?si=x', 'LINK'), esperado)
  assert.deepEqual(miniaturaDe('https://youtube.com/shorts/dQw4w9WgXcQ', 'LINK'), esperado)
})

test('imagen directa, Instagram, sin video o inseguro', () => {
  assert.deepEqual(miniaturaDe('https://x.com/a.gif', 'LINK'), { tipo: 'imagen', src: 'https://x.com/a.gif' })
  assert.equal(miniaturaDe('https://instagram.com/p/abc', 'LINK'), null)
  assert.equal(miniaturaDe(null, null), null)
  assert.equal(miniaturaDe('http://x.com/a.mp4', 'UPLOAD'), null)
})
