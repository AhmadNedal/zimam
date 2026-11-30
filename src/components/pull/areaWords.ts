// What the page says of an area, and of why a file is in it.
import type { Area, Placed } from '@/lib/areas'
import { formatPath, i18n } from '@/locale'

const { t } = i18n.global

/** An area's name. */
export const areaName = (area: Area) => t(`areas.names.${area}`)

/** The areas a framework's own rules place files in. */
type Side = 'frontend' | 'backend' | 'mobile' | 'code' | 'config'

/** What a file's area is called, or what it is when it's in none, as a tag beside it says. */
export const placeName = ({ area }: Placed) => (area ? areaName(area) : t('areas.vendoredTag'))

// A reason is said once in each language: every file's header and row says it again whenever the files change.
const said = new WeakMap<Placed, { locale: string; text: string }>()

/** Why a file is in its area, or out of them all, in a sentence. Paths in it read left to right in Arabic too. */
export function reasonOf(placed: Placed): string {
  const locale = i18n.global.locale.value
  const known = said.get(placed)
  if (known?.locale === locale) return known.text
  const text = say(placed)
  said.set(placed, { locale, text })
  return text
}

function say({ area, why }: Placed): string {
  switch (why.by) {
    case 'rule':
      return t('areas.why.rule', { pattern: formatPath(why.pattern) })
    case 'attribute':
      return t('areas.why.attribute', { attribute: formatPath(why.attribute) })
    case 'testName':
      return t('areas.why.testName', { name: formatPath(why.name) })
    case 'testFolder':
    case 'content':
    case 'folder':
      return t(`areas.why.${why.by}`, { folder: formatPath(why.folder) })
    case 'rspec':
      return t('areas.why.rspec', { folder: formatPath('spec/') })
    case 'framework':
      return t(`areas.why.framework.${area as Side}`, {
        app: t(`areas.apps.${why.framework}`),
        where: formatPath(why.where),
      })
    case 'project':
      return why.root
        ? t('areas.why.project', { app: t(`areas.apps.${why.framework}`), root: formatPath(why.root) })
        : t('areas.why.projectRoot', { app: t(`areas.apps.${why.framework}`) })
    case 'browser':
      return t('areas.why.browser', { app: t(`areas.apps.${why.framework}`) })
    default:
      return t(`areas.why.${why.by}`)
  }
}
