import { useEffect, useState } from 'react'

/**
 * Version ordinateur (ticket n°31) : un grand écran et une souris. Les deux comptent : un iPad
 * en paysage est large, mais on le touche du doigt, et il garde la mise en page du téléphone.
 * La même requête sert au CSS (styles.css, « Version ordinateur »).
 */
export const DESKTOP_QUERY = '(min-width: 1024px) and (hover: hover) and (pointer: fine)'

export function useDesktop(): boolean {
  const [desktop, setDesktop] = useState(() => window.matchMedia(DESKTOP_QUERY).matches)
  useEffect(() => {
    const query = window.matchMedia(DESKTOP_QUERY)
    const update = () => setDesktop(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return desktop
}
