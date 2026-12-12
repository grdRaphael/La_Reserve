import { type FormEvent, useState } from 'react'
import { signIn } from '../lib/signIn'

/**
 * L'écran de connexion (ticket n°11) : identifiant et mot de passe. Les champs portent les
 * bons « autocomplete » : l'iPhone propose d'enregistrer le mot de passe, puis le remplit avec Face ID.
 */
export function LoginScreen() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError(null)
    const result = await signIn(String(data.get('username') ?? ''), String(data.get('password') ?? ''))
    if (result.ok) {
      // Un vrai rechargement : l'iPhone y voit une connexion réussie et propose d'enregistrer le mot de passe.
      window.location.replace(window.location.pathname + window.location.search)
      return
    }
    setBusy(false)
    setError(result.message)
  }

  return (
    <main className="login">
      <form className="login-card" onSubmit={submit} method="post">
        <h1>La Réserve</h1>
        <p className="login-lead">Connecte-toi pour retrouver tes photos.</p>
        <label className="login-field">
          <span>Identifiant</span>
          <input
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
          />
        </label>
        <label className="login-field">
          <span>Mot de passe</span>
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        <button className="login-submit" type="submit" disabled={busy}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
    </main>
  )
}
