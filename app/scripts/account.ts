/**
 * Crée un compte de la connexion privée, ou change son mot de passe (ticket n°11).
 * Pas d'inscription dans l'app : c'est ce script qui crée les comptes.
 *
 *   npm run account -- <identifiant> --prod     (la vraie base)
 *   npm run account -- <identifiant> --local    (la base de l'ordinateur)
 *
 * Le mot de passe se tape ici, sans s'afficher : il ne quitte jamais l'ordinateur. Seule son
 * empreinte part dans la base. Changer le mot de passe déconnecte tous les appareils du compte.
 */
import { spawnSync } from 'node:child_process'
import { hashPassword, MIN_PASSWORD_LENGTH } from '../server/password'

const TARGETS = {
  '--prod': ['reserve-db', '--remote'],
  '--test': ['reserve-db-test', '--remote', '--env', 'preview'],
  '--local': ['reserve-db', '--local'],
} as const

/** Lit une ligne sans l'afficher à l'écran. */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    process.stdout.write(question)
    const stdin = process.stdin
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    let text = ''
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off('data', onData)
          process.stdout.write('\n')
          resolve(text)
          return
        }
        if (char === '\u0003') process.exit(1)
        if (char === '\u007f') text = text.slice(0, -1)
        else text += char
      }
    }
    stdin.on('data', onData)
  })
}

async function main() {
  const args = process.argv.slice(2)
  const username = args.find((arg) => !arg.startsWith('--'))?.toLowerCase()
  const flag = args.find((arg): arg is keyof typeof TARGETS => arg in TARGETS)
  if (!username || !flag || !/^[a-z0-9._-]{2,32}$/.test(username)) {
    console.error('Usage : npm run account -- <identifiant> --prod | --test | --local')
    console.error('Identifiant : 2 à 32 caractères, lettres minuscules, chiffres, « . », « _ » ou « - ».')
    process.exit(1)
  }

  const password = await askHidden(`Mot de passe pour « ${username} » : `)
  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(`Trop court : ${MIN_PASSWORD_LENGTH} caractères au moins.`)
    process.exit(1)
  }
  if ((await askHidden('Encore une fois : ')) !== password) {
    console.error('Les deux mots de passe ne sont pas les mêmes.')
    process.exit(1)
  }

  const { hash, salt, iterations } = await hashPassword(password)
  // Les valeurs sont sûres à écrire telles quelles : identifiant vérifié ci-dessus, base64, nombre.
  const sql = [
    `INSERT INTO account (id, username, password_hash, password_salt, password_iterations)`,
    `VALUES ('${crypto.randomUUID()}', '${username}', '${hash}', '${salt}', ${iterations})`,
    `ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash,`,
    `password_salt = excluded.password_salt, password_iterations = excluded.password_iterations,`,
    `failed_logins = 0, locked_until = NULL;`,
    `DELETE FROM session WHERE account_id = (SELECT id FROM account WHERE username = '${username}');`,
  ].join(' ')

  const [database, ...options] = TARGETS[flag]
  const result = spawnSync('npx', ['wrangler', 'd1', 'execute', database, ...options, '--command', sql], {
    stdio: ['inherit', 'pipe', 'inherit'],
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    console.error('La base n’a pas accepté le compte (voir le message ci-dessus).')
    process.exit(1)
  }
  console.log(`Compte « ${username} » prêt. Ses anciennes sessions sont fermées.`)
}

void main()
