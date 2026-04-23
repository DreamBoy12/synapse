import { promises as fs } from "node:fs"
import path from "node:path"

export class JsonSessionStore {
  constructor(filePath) {
    this.filePath = filePath
  }

  async get(sessionToken) {
    const data = await this.readAll()
    return data[sessionToken] ?? null
  }

  async set(sessionToken, session) {
    const data = await this.readAll()
    data[sessionToken] = session
    await this.writeAll(data)
  }

  async delete(sessionToken) {
    const data = await this.readAll()
    delete data[sessionToken]
    await this.writeAll(data)
  }

  async readAll() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })

    try {
      const raw = await fs.readFile(this.filePath, "utf8")
      return JSON.parse(raw)
    } catch (error) {
      if (error && typeof error === "object" && "code" in error) {
        if (error.code === "ENOENT") {
          return {}
        }
      }
      throw error
    }
  }

  async writeAll(data) {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    await fs.writeFile(this.filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8")
  }
}
