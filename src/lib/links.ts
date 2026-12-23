import { getDb } from "#lib/db"
import { syncTodos } from "#lib/sync"
import { safeTursoBatch, safeTursoExecute } from "#lib/turso"
import { buildRemoteTombstoneStmts, recordLocalTombstones } from "#lib/tombstones"
import { getAppMode } from "#lib/config"
import { isHttpUrl } from "#lib/url"
import { randomUUID } from "#lib/uuid"
import type { Link, LinkTag, LinkWithTags, CreateLinkInput, UpdateLinkInput } from "#lib/types/link"

function backgroundSync() {
  if (getAppMode() !== "cloud") return
  syncTodos({ silent: true }).catch(err => console.warn("Links background sync failed:", err))
}

export const LINKS_PAGE_SIZE = 50

export interface LinksPageCursor {
  created_at: string
  id:        string
}

export interface GetLinksPageParams {
  limit:  number
  cursor?: LinksPageCursor | null
  query?:  string
  tag?:    string
}

export interface LinksPage {
  links:      LinkWithTags[]
  nextCursor: LinksPageCursor | null
}

async function attachTagsToPage(links: Link[]): Promise<LinkWithTags[]> {
  if (links.length === 0) return []
  const db = await getDb()
  const placeholders = links.map((_, i) => `$${i + 1}`).join(",")
  const ids = links.map(l => l.id)
  const tags = await db.select<LinkTag[]>(
    `SELECT * FROM link_tags WHERE link_id IN (${placeholders}) ORDER BY created_at ASC`,
    ids
  )

  const tagMap = new Map<string, string[]>()
  for (const tag of tags) {
    const list = tagMap.get(tag.link_id) ?? []
    list.push(tag.name)
    tagMap.set(tag.link_id, list)
  }

  return links.map(l => ({ ...l, tags: tagMap.get(l.id) ?? [] }))
}

export async function getLinksPage({ limit, cursor, query, tag }: GetLinksPageParams): Promise<LinksPage> {
  const db = await getDb()
  const trimmedQuery = query?.trim()
  let links: Link[]

  if (tag) {
    if (cursor) {
      links = await db.select<Link[]>(
        `SELECT DISTINCT l.* FROM links l
         JOIN link_tags t ON t.link_id = l.id
         WHERE t.name = $1 AND (l.created_at < $2 OR (l.created_at = $2 AND l.id < $3))
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT $4`,
        [tag, cursor.created_at, cursor.id, limit]
      )
    } else {
      links = await db.select<Link[]>(
        `SELECT DISTINCT l.* FROM links l
         JOIN link_tags t ON t.link_id = l.id
         WHERE t.name = $1
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT $2`,
        [tag, limit]
      )
    }
  } else if (trimmedQuery) {
    const like = `%${trimmedQuery}%`
    if (cursor) {
      links = await db.select<Link[]>(
        `SELECT l.* FROM links l
         WHERE (l.title LIKE $1 OR l.url LIKE $2)
           AND (l.created_at < $3 OR (l.created_at = $3 AND l.id < $4))
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT $5`,
        [like, like, cursor.created_at, cursor.id, limit]
      )
    } else {
      links = await db.select<Link[]>(
        `SELECT l.* FROM links l
         WHERE l.title LIKE $1 OR l.url LIKE $2
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT $3`,
        [like, like, limit]
      )
    }
  } else {
    if (cursor) {
      links = await db.select<Link[]>(
        `SELECT l.* FROM links l
         WHERE l.created_at < $1 OR (l.created_at = $1 AND l.id < $2)
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT $3`,
        [cursor.created_at, cursor.id, limit]
      )
    } else {
      links = await db.select<Link[]>(
        `SELECT l.* FROM links l
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT $1`,
        [limit]
      )
    }
  }

  const withTags = await attachTagsToPage(links)
  const nextCursor: LinksPageCursor | null =
    links.length < limit
      ? null
      : { created_at: links[links.length - 1].created_at, id: links[links.length - 1].id }
  return { links: withTags, nextCursor }
}

// ── Queries ──────────────────────────────────────────────────────────────────

export async function getLinks(): Promise<LinkWithTags[]> {
  const db    = await getDb()
  const links = await db.select<Link[]>("SELECT * FROM links ORDER BY created_at DESC")
  const tags  = await db.select<LinkTag[]>("SELECT * FROM link_tags ORDER BY created_at ASC")

  const tagMap = new Map<string, string[]>()
  for (const tag of tags) {
    const list = tagMap.get(tag.link_id) ?? []
    list.push(tag.name)
    tagMap.set(tag.link_id, list)
  }

  return links.map(l => ({ ...l, tags: tagMap.get(l.id) ?? [] }))
}

export async function searchLinks(query: string): Promise<LinkWithTags[]> {
  const db   = await getDb()
  const like = `%${query}%`
  const links = await db.select<Link[]>(
    "SELECT * FROM links WHERE title LIKE $1 OR url LIKE $2 ORDER BY created_at DESC",
    [like, like]
  )
  const ids  = links.map(l => l.id)
  if (!ids.length) return []

  const tags = await db.select<LinkTag[]>("SELECT * FROM link_tags ORDER BY created_at ASC")
  const tagMap = new Map<string, string[]>()
  for (const tag of tags) {
    const list = tagMap.get(tag.link_id) ?? []
    list.push(tag.name)
    tagMap.set(tag.link_id, list)
  }

  return links.map(l => ({ ...l, tags: tagMap.get(l.id) ?? [] }))
}

export async function getLinksByTag(tag: string): Promise<LinkWithTags[]> {
  const db = await getDb()
  const links = await db.select<Link[]>(
    `SELECT DISTINCT l.* FROM links l
     JOIN link_tags t ON t.link_id = l.id
     WHERE t.name = $1
     ORDER BY l.created_at DESC`,
    [tag]
  )

  const tags = await db.select<LinkTag[]>("SELECT * FROM link_tags ORDER BY created_at ASC")
  const tagMap = new Map<string, string[]>()
  for (const t of tags) {
    const list = tagMap.get(t.link_id) ?? []
    list.push(t.name)
    tagMap.set(t.link_id, list)
  }

  return links.map(l => ({ ...l, tags: tagMap.get(l.id) ?? [] }))
}

export async function checkDuplicateUrl(url: string): Promise<boolean> {
  const db   = await getDb()
  const rows = await db.select<Link[]>("SELECT id FROM links WHERE url = $1", [url])
  return rows.length > 0
}

export async function getAllUsedTags(): Promise<string[]> {
  const db   = await getDb()
  const rows = await db.select<{ name: string }[]>(
    "SELECT DISTINCT name FROM link_tags ORDER BY name ASC"
  )
  return rows.map(r => r.name)
}

/** Returns the total number of saved links across all pages. */
export async function getLinksCount(): Promise<number> {
  const db = await getDb()
  const [{ count }] = await db.select<{ count: number }[]>("SELECT COUNT(*) AS count FROM links")
  return count
}

// ── Mutations ────────────────────────────────────────────────────────────────

export async function createLink(input: CreateLinkInput): Promise<LinkWithTags> {
  if (!isHttpUrl(input.url)) {
    throw new Error("Only http:// and https:// URLs are supported")
  }

  const db  = await getDb()
  const id  = randomUUID()
  const now = new Date().toISOString()

  const link: Link = {
    id,
    url:         input.url,
    title:       input.title,
    favicon_url: input.favicon_url,
    created_at:  now,
    updated_at:  now,
  }

  await db.execute(
    "INSERT INTO links (id, url, title, favicon_url, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)",
    [link.id, link.url, link.title, link.favicon_url, link.created_at, link.updated_at]
  )

  const rows = input.tags.map(name => ({ id: randomUUID(), name }))
  for (const { id: tagId, name } of rows) {
    await db.execute(
      "INSERT INTO link_tags (id, link_id, name, created_at) VALUES ($1,$2,$3,$4)",
      [tagId, link.id, name, now]
    )
  }

  await safeTursoBatch([
    {
      sql: "INSERT OR IGNORE INTO links (id,url,title,favicon_url,created_at,updated_at) VALUES (?,?,?,?,?,?)",
      args: [link.id, link.url, link.title, link.favicon_url, link.created_at, link.updated_at],
    },
    ...rows.map(({ id: tagId, name }) => ({
      sql: "INSERT OR IGNORE INTO link_tags (id,link_id,name,created_at) VALUES (?,?,?,?)",
      args: [tagId, link.id, name, now],
    })),
  ])

  backgroundSync()
  return { ...link, tags: input.tags }
}

export async function updateLink(id: string, input: UpdateLinkInput): Promise<void> {
  const title = input.title?.trim()
  if (!title) {
    return
  }

  const db         = await getDb()
  const updated_at = new Date().toISOString()

  await db.execute(
    "UPDATE links SET title=$1, updated_at=$2 WHERE id=$3",
    [title, updated_at, id]
  )

  await safeTursoExecute(
    "UPDATE links SET title=?, updated_at=? WHERE id=?",
    [title, updated_at, id]
  )

  backgroundSync()
}

export async function deleteLink(id: string): Promise<void> {
  const db = await getDb()
  const deletedAt = new Date().toISOString()
  const tagRows = await db.select<{ id: string }[]>(
    "SELECT id FROM link_tags WHERE link_id = $1",
    [id]
  )
  const tagIds = tagRows.map(t => t.id)

  await recordLocalTombstones("links", [id], deletedAt)
  await recordLocalTombstones("link_tags", tagIds, deletedAt)
  await db.execute("DELETE FROM link_tags WHERE link_id = $1", [id])
  await db.execute("DELETE FROM links WHERE id = $1", [id])

  await safeTursoBatch([
    ...buildRemoteTombstoneStmts("links", [id], deletedAt),
    ...buildRemoteTombstoneStmts("link_tags", tagIds, deletedAt),
    { sql: "DELETE FROM link_tags WHERE link_id = ?", args: [id] },
    { sql: "DELETE FROM links WHERE id = ?", args: [id] },
  ])

  backgroundSync()
}

export async function setTagsForLink(linkId: string, tags: string[]): Promise<void> {
  const db  = await getDb()
  const now = new Date().toISOString()

  const existing = await db.select<LinkTag[]>(
    "SELECT id, link_id, name, created_at FROM link_tags WHERE link_id = $1",
    [linkId]
  )
  const desiredNames = new Set(tags)
  const keptNames = new Set<string>()
  const removedIds: string[] = []

  for (const row of existing) {
    if (desiredNames.has(row.name) && !keptNames.has(row.name)) {
      keptNames.add(row.name)
    } else {
      removedIds.push(row.id)
    }
  }

  const addedRows: { id: string; name: string }[] = []
  const seenAdded = new Set<string>()
  for (const name of tags) {
    if (!keptNames.has(name) && !seenAdded.has(name)) {
      seenAdded.add(name)
      addedRows.push({ id: randomUUID(), name })
    }
  }

  if (removedIds.length === 0 && addedRows.length === 0) return

  await recordLocalTombstones("link_tags", removedIds, now)
  for (const id of removedIds) {
    await db.execute("DELETE FROM link_tags WHERE id = $1", [id])
  }
  for (const { id, name } of addedRows) {
    await db.execute(
      "INSERT INTO link_tags (id, link_id, name, created_at) VALUES ($1,$2,$3,$4)",
      [id, linkId, name, now]
    )
  }

  await safeTursoBatch([
    ...buildRemoteTombstoneStmts("link_tags", removedIds, now),
    ...removedIds.map(id => ({ sql: "DELETE FROM link_tags WHERE id = ?", args: [id] })),
    ...addedRows.map(({ id, name }) => ({
      sql: "INSERT OR IGNORE INTO link_tags (id,link_id,name,created_at) VALUES (?,?,?,?)",
      args: [id, linkId, name, now],
    })),
  ])
  backgroundSync()
}
