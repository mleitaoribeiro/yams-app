// The plan fixes `initialLang` and `useT` in this file beside the provider, so the fast-refresh rule is off.
/* oxlint-disable react/only-export-components */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { allowedPoints } from '../game/rules'
import { UPPER, type Category } from '../game/types'
import { en } from './en'
import { pt, type Messages } from './pt'

export type Lang = 'pt' | 'en'

const STORAGE_KEY = 'yams.lang'
const DICTIONARIES: Record<Lang, Messages> = { pt, en }

/** The stored choice if valid, else Portuguese for Portuguese phones, else English. */
export function initialLang(stored: string | null, navigatorLanguage: string): Lang {
  if (stored === 'pt' || stored === 'en') return stored
  return navigatorLanguage.toLowerCase().startsWith('pt') ? 'pt' : 'en'
}

type Params = Record<string, string | number>

interface I18n {
  t(key: keyof Messages, params?: Params): string
  lang: Lang
  setLang(lang: Lang): void
  categoryName(category: Category): string
  hint(category: Category): string
}

const Context = createContext<I18n | null>(null)

function interpolate(template: string, params?: Params): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => String(params[name] ?? whole))
}

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const initial = initialLang(readStored(), navigator.language)
    document.documentElement.lang = initial
    return initial
  })

  const value = useMemo<I18n>(() => {
    const dictionary = DICTIONARIES[lang]
    const t = (key: keyof Messages, params?: Params) => interpolate(dictionary[key], params)
    const categoryName = (c: Category) => t(`box.${c}`)
    const hint = (c: Category) => {
      const allowed = allowedPoints(c)
      const [, second = 0] = allowed
      if (UPPER.includes(c)) {
        return `${allowed.slice(0, 3).join(', ')} … ${allowed[allowed.length - 1]}`
      }
      return allowed.length === 2 ? t('hint.fixed', { points: second }) : t('hint.sum')
    }
    const setLang = (next: Lang) => {
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {
        // Storage can be unavailable (private mode); the choice then lasts until reload.
      }
      document.documentElement.lang = next
      setLangState(next)
    }
    return { t, lang, setLang, categoryName, hint }
  }, [lang])

  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useT(): I18n {
  const value = useContext(Context)
  if (!value) throw new Error('useT must be used inside <I18nProvider>')
  return value
}
