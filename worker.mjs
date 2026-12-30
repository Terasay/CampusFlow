import { DurableObject } from 'cloudflare:workers'
import { httpServerHandler } from 'cloudflare:node'
import { createServer } from 'node:http'
import { AsyncLocalStorage } from 'node:async_hooks'
import { application } from './api.mjs'
import { initialize } from './db.mjs'

function database(storage) {
  const { sql } = storage
  return initialize({
    exec: (statement) => sql.exec(statement),
    transaction: (fn) => storage.transactionSync(fn),
    prepare(statement) {
      const all = (...args) => sql.exec(statement, ...args).toArray()
      return {
        all,
        get: (...args) => all(...args)[0],
        run(...args) {
          sql.exec(statement, ...args)
          return sql
            .exec(
              'SELECT changes() AS changes, last_insert_rowid() AS lastInsertRowid',
            )
            .one()
        },
      }
    },
  })
}

const current = new AsyncLocalStorage()
const router = httpServerHandler(
  createServer((req, res) => current.getStore()(req, res)),
)

export class Campus extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.app = application(database(ctx.storage), true)
  }

  fetch(request) {
    return current.run(this.app, () =>
      router.fetch(request, this.env, this.ctx),
    )
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== '/healthz' && !url.pathname.startsWith('/api/'))
      return new Response('Not found', { status: 404 })
    const origin = request.headers.get('origin')
    if (origin && origin !== url.origin)
      return Response.json({ error: 'Доступ закрыт' }, { status: 403 })
    return env.CAMPUS.getByName('campusflow').fetch(request)
  },
}
