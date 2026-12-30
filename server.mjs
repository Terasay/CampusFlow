import express from 'express'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { application } from './api.mjs'
import { openDatabase } from './sqlite.mjs'

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('data', { recursive: true })
  const app = application(openDatabase('data/campusflow.sqlite'))
  if (process.argv.includes('--dev')) {
    const { createServer } = await import('vite')
    app.use(
      (
        await createServer({
          server: {
            middlewareMode: true,
            fs: { deny: ['**/data/**', '**/.git/**', '**/.env*'] },
          },
          appType: 'spa',
        })
      ).middlewares,
    )
  } else app.use(express.static('dist'))
  const port = Number(process.env.PORT || 4178)
  app.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port))
}
