import { DatabaseSync } from 'node:sqlite'
import { initialize } from './db.mjs'

export function openDatabase(file) {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000')
  db.transaction = (operation) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = operation()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return initialize(db)
}
