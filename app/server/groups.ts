import { assignGroups } from '../shared/groups'

type Row = { id: string; folder: string; takenAt: string | null; burstId: string | null }

/**
 * Recalcule les rafales et séries (shared/groups.ts) à partir des photos déjà en ligne,
 * sans réimporter : pour les dossiers donnés, ou pour toute la réserve. Seules les photos
 * dont le groupe change sont réécrites. Renvoie le nombre de photos regroupées.
 */
export async function regroup(db: D1Database, folders: string[] | null = null): Promise<number> {
  const select = 'select id, folder, taken_at as takenAt, burst_id as burstId from photo'
  const { results: rows } = await (folders === null
    ? db.prepare(select)
    : db.prepare(`${select} where folder in (select value from json_each(?1))`).bind(JSON.stringify(folders))
  ).all<Row>()

  const groups = assignGroups(rows)
  const changes = new Map<string | null, string[]>()
  for (const row of rows) {
    const next = groups.get(row.id) ?? null
    if (next === row.burstId) continue
    changes.set(next, [...(changes.get(next) ?? []), row.id])
  }

  const statements = [...changes].map(([burstId, ids]) =>
    db
      .prepare('update photo set burst_id = ?1 where id in (select value from json_each(?2))')
      .bind(burstId, JSON.stringify(ids)),
  )
  // Par paquets, pour rester loin des limites de D1 lors du premier regroupement.
  for (let start = 0; start < statements.length; start += 200) {
    await db.batch(statements.slice(start, start + 200))
  }
  return groups.size
}
