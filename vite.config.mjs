import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const models = new Map(
  ['eng', 'rus', 'kaz'].map((code) => {
    const name = code + '.traineddata.gz'
    return [
      'ocr/' + name,
      'node_modules/@tesseract.js-data/' + code + '/4.0.0_best_int/' + name,
    ]
  }),
)

export default defineConfig({
  plugins: [
    {
      name: 'campus-ocr',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const file = models.get(req.url.slice(1))
          if (!file) return next()
          res.setHeader('Content-Type', 'application/gzip')
          res.end(readFileSync(file))
        })
      },
      generateBundle() {
        for (const [fileName, path] of models)
          this.emitFile({ type: 'asset', fileName, source: readFileSync(path) })
      },
    },
  ],
})
