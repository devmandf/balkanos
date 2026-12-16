import { AsYouType, getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js'
import { useMemo } from 'react'

export const PAYS_DEPART: CountryCode = 'SN'

/** Tous les pays, nommés en français et triés (Sénégal par défaut). */
function listePays() {
  const noms = new Intl.DisplayNames(['fr'], { type: 'region' })
  return getCountries()
    .map((code) => ({ code, nom: noms.of(code) ?? code, indicatif: getCountryCallingCode(code) }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
}

/** Met en forme les chiffres tapés selon le pays : « 771572284 » → « 77 157 22 84 ». */
export function formaterNumero(pays: CountryCode, saisie: string) {
  const chiffres = saisie.replace(/\D/g, '')
  const indicatif = getCountryCallingCode(pays)
  if (!chiffres) return ''
  return new AsYouType().input(`+${indicatif}${chiffres}`).replace(/^\+\d+\s?/, '')
}

/** Le numéro complet enregistré : « +221 77 157 22 84 » (20 caractères au plus). */
export function numeroComplet(pays: CountryCode, saisie: string) {
  const chiffres = saisie.replace(/\D/g, '')
  if (!chiffres) return ''
  const n = parsePhoneNumberFromString(chiffres, pays)
  if (n?.isValid()) {
    const joli = n.formatInternational()
    return joli.length <= 20 ? joli : n.number
  }
  return `+${getCountryCallingCode(pays)} ${formaterNumero(pays, chiffres)}`.slice(0, 20)
}

export function numeroValide(pays: CountryCode, saisie: string) {
  return Boolean(parsePhoneNumberFromString(saisie.replace(/\D/g, ''), pays)?.isValid())
}

type Props = {
  pays: CountryCode
  saisie: string
  onChange: (pays: CountryCode, saisie: string) => void
  champ: string
}

/** Choix du pays (l'indicatif s'affiche tout seul) puis le numéro, mis en forme pendant la saisie. */
export default function Telephone({ pays, saisie, onChange, champ }: Props) {
  const tous = useMemo(listePays, [])
  return (
    <>
      <select
        aria-label="Pays"
        value={pays}
        onChange={(e) => {
          const p = e.target.value as CountryCode
          onChange(p, formaterNumero(p, saisie))
        }}
        className={`${champ} cursor-pointer [color-scheme:dark]`}
      >
        {tous.map((p) => (
          <option key={p.code} value={p.code} className="bg-[#141417] text-white">
            {p.nom} (+{p.indicatif})
          </option>
        ))}
      </select>
      <div className={`${champ} flex items-center gap-2 focus-within:border-white/45 focus-within:bg-white/[0.06]`}>
        <span className="shrink-0 font-medium text-white">+{getCountryCallingCode(pays)}</span>
        <input
          type="tel"
          inputMode="tel"
          aria-label="Numéro"
          placeholder="Numéro"
          autoComplete="tel-national"
          maxLength={18}
          value={saisie}
          onChange={(e) => {
            const v = e.target.value
            // Numéro collé avec son indicatif (« +33 6 12… ») : on choisit le pays tout seul.
            if (v.trim().startsWith('+')) {
              const n = parsePhoneNumberFromString(v)
              if (n?.country) {
                return onChange(n.country, formaterNumero(n.country, n.nationalNumber))
              }
            }
            onChange(pays, formaterNumero(pays, v))
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-texte outline-none placeholder:text-[rgb(142_142_147/0.75)]"
        />
      </div>
    </>
  )
}
