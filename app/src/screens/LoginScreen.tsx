import { type FormEvent, useEffect, useState } from 'react'
import { fetchAuthStatus, signIn, signUp } from '../lib/signIn'

type Mode = 'signin' | 'signup'

/** Le code d'un lien d'invitation (« /?invitation=K7M2P-QX9RB »). */
function invitationFromUrl(): string {
  return new URLSearchParams(window.location.search).get('invitation') ?? ''
}

/**
 * L'écran de connexion (ticket n°11) : se connecter, ou créer son compte. Le tout premier compte
 * se crée librement et devient administrateur ; ensuite, il faut un code d'invitation.
 * Les champs portent les bons « autocomplete » : l'iPhone propose un mot de passe solide,
 * l'enregistre, puis le remplit avec Face ID.
 */
export function LoginScreen() {
  const [invitation] = useState(invitationFromUrl)
  const [mode, setMode] = useState<Mode>(invitation ? 'signup' : 'signin')
  const [firstAccount, setFirstAccount] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void fetchAuthStatus().then((status) => {
      if (status?.firstAccount) {
        setFirstAccount(true)
        setMode('signup')
      }
    })
  }, [])

  const switchTo = (next: Mode) => {
    setMode(next)
    setError(null)
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const username = String(data.get('username') ?? '')
    const password = String(data.get('password') ?? '')
    setBusy(true)
    setError(null)
    const result =
      mode === 'signin'
        ? await signIn(username, password)
        : await signUp(username, password, String(data.get('invitation') ?? ''))
    if (result.ok) {
      // Un vrai rechargement, sans le code dans l'adresse : l'iPhone y voit une connexion
      // réussie et propose d'enregistrer le mot de passe.
      window.location.replace(window.location.pathname)
      return
    }
    setBusy(false)
    setError(result.message)
  }

  const signup = mode === 'signup'
  return (
    <main className="login">
      <form className="login-card" onSubmit={submit} method="post" key={mode}>
        <h1>La Réserve</h1>
        <p className="login-lead">
          {!signup
            ? 'Connecte-toi pour retrouver tes photos.'
            : firstAccount
              ? 'Crée le premier compte : c’est lui qui pourra inviter.'
              : 'Crée ton compte avec ton code d’invitation.'}
        </p>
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
          <input
            name="password"
            type="password"
            autoComplete={signup ? 'new-password' : 'current-password'}
            minLength={signup ? 10 : undefined}
            required
          />
          {signup && <small>10 caractères au moins. L’iPhone peut en proposer un.</small>}
        </label>
        {signup && !firstAccount && (
          <label className="login-field">
            <span>Code d’invitation</span>
            <input
              name="invitation"
              defaultValue={invitation}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="K7M2P-QX9RB"
              required
            />
          </label>
        )}
        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        <button className="login-submit" type="submit" disabled={busy}>
          {busy ? (signup ? 'Création…' : 'Connexion…') : signup ? 'Créer mon compte' : 'Se connecter'}
        </button>
        {!firstAccount && (
          <button
            className="login-switch"
            type="button"
            onClick={() => switchTo(signup ? 'signin' : 'signup')}
          >
            {signup ? 'J’ai déjà un compte' : 'Créer un compte'}
          </button>
        )}
      </form>
    </main>
  )
}
