import { type FormEvent, useEffect, useState } from 'react'
import { fetchAuthStatus, fetchResetInfo, resetPassword, signIn, signUp } from '../lib/signIn'

type Mode = 'signin' | 'signup' | 'reset'

/** Le code d'un lien d'invitation (« /?invitation=K7M2P-QX9RB ») ou de réinitialisation. */
function codeFromUrl(name: 'invitation' | 'reinitialisation'): string {
  return new URLSearchParams(window.location.search).get(name) ?? ''
}

/**
 * L'écran de connexion (ticket n°11) : se connecter, ou créer son compte. Le tout premier compte
 * se crée librement et devient administrateur ; ensuite, il faut un code d'invitation.
 * Les champs portent les bons « autocomplete » : l'iPhone propose un mot de passe solide,
 * l'enregistre, puis le remplit avec Face ID.
 */
export function LoginScreen() {
  const [invitation] = useState(() => codeFromUrl('invitation'))
  const [resetCode] = useState(() => codeFromUrl('reinitialisation'))
  const [mode, setMode] = useState<Mode>(resetCode ? 'reset' : invitation ? 'signup' : 'signin')
  /** Le compte du lien de réinitialisation : undefined pendant la vérification, null s'il a expiré. */
  const [resetFor, setResetFor] = useState<string | null | undefined>(undefined)
  const [firstAccount, setFirstAccount] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (resetCode) {
      void fetchResetInfo(resetCode).then((info) => setResetFor(info?.username ?? null))
      return
    }
    void fetchAuthStatus().then((status) => {
      if (status?.firstAccount) {
        setFirstAccount(true)
        setMode('signup')
      }
    })
  }, [resetCode])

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
      mode === 'reset'
        ? await resetPassword(resetCode, password)
        : mode === 'signin'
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

  if (mode === 'reset') {
    return (
      <main className="login">
        <form className="login-card" onSubmit={submit} method="post">
          <h1>La Réserve</h1>
          {resetFor === undefined && <p className="login-lead">Vérification du lien…</p>}
          {resetFor === null && (
            <>
              <p className="login-lead">Ce lien n’est plus valable. Demande-en un nouveau.</p>
              <button className="login-switch" type="button" onClick={() => window.location.replace('/')}>
                Se connecter
              </button>
            </>
          )}
          {resetFor && (
            <>
              <p className="login-lead">Choisis un nouveau mot de passe.</p>
              <label className="login-field">
                <span>Identifiant</span>
                <input name="username" autoComplete="username" value={resetFor} readOnly />
              </label>
              <label className="login-field">
                <span>Nouveau mot de passe</span>
                <input name="password" type="password" autoComplete="new-password" minLength={10} required />
                <small>10 caractères au moins. L’iPhone peut en proposer un.</small>
              </label>
              {error && (
                <p className="login-error" role="alert">
                  {error}
                </p>
              )}
              <button className="login-submit" type="submit" disabled={busy}>
                {busy ? 'Enregistrement…' : 'Enregistrer et me connecter'}
              </button>
            </>
          )}
        </form>
      </main>
    )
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
