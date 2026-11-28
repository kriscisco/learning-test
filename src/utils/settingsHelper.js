import { supabase } from '../supabase'

export const DEFAULT_SETTINGS = {
  passThreshold: 85,
  questionCounts: [5, 10, 20, 30],
  allowAll: true,
  periods: ['UTS', 'UAS'],
  activePeriod: 'UAS',
  allowPeriodSwitch: true,
}

const LOCAL_STORAGE_KEY = 'app_learning_settings'

function normalizeSettings(raw) {
  const periods =
    Array.isArray(raw?.periods) && raw.periods.length > 0
      ? Array.from(new Set(raw.periods.map((p) => String(p).trim()).filter(Boolean)))
      : DEFAULT_SETTINGS.periods

  const activePeriod =
    raw?.activePeriod && periods.includes(String(raw.activePeriod).trim())
      ? String(raw.activePeriod).trim()
      : periods[periods.length - 1] || DEFAULT_SETTINGS.activePeriod

  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    passThreshold: Number(raw?.passThreshold) || DEFAULT_SETTINGS.passThreshold,
    questionCounts:
      Array.isArray(raw?.questionCounts) && raw.questionCounts.length > 0
        ? Array.from(new Set(raw.questionCounts.map(Number).filter((n) => n > 0))).sort((a, b) => a - b)
        : DEFAULT_SETTINGS.questionCounts,
    allowAll: raw?.allowAll ?? true,
    periods,
    activePeriod,
    allowPeriodSwitch: raw?.allowPeriodSwitch ?? true,
  }
}

export function getQuestionPeriod(question) {
  const val = question?.image_prompt ? String(question.image_prompt).trim() : ''
  return val || 'UTS'
}

export function applyPeriodFilter(query, period) {
  const clean = period ? String(period).trim() : ''
  if (!clean || clean === 'ALL') return query
  if (clean === 'UTS') {
    return query.or('image_prompt.is.null,image_prompt.eq.UTS')
  }
  return query.eq('image_prompt', clean)
}

export function getLocalSettings() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY)
    if (raw) {
      return normalizeSettings(JSON.parse(raw))
    }
  } catch (err) {
    console.error('Gagal membaca local settings:', err)
  }
  return DEFAULT_SETTINGS
}

export function saveLocalSettings(settings) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(settings))
  } catch (err) {
    console.error('Gagal menyimpan local settings:', err)
  }
}

export async function fetchAppSettings() {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, name')
      .like('name', '__sys_config__:%')
      .limit(1)

    if (error) throw error

    if (data && data.length > 0) {
      const rawJson = data[0].name.replace(/^__sys_config__:/, '')
      const parsed = JSON.parse(rawJson)
      const settings = {
        ...normalizeSettings(parsed),
        id: data[0].id,
      }
      saveLocalSettings(settings)
      return settings
    }
  } catch (err) {
    console.error('Gagal mengambil app settings dari database:', err)
  }
  return getLocalSettings()
}

export async function updateAppSettings(newSettings) {
  const cleanSettings = normalizeSettings(newSettings)
  delete cleanSettings.id

  saveLocalSettings(cleanSettings)

  try {
    const configString = '__sys_config__:' + JSON.stringify(cleanSettings)

    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .like('name', '__sys_config__:%')
      .limit(1)

    if (existing && existing.length > 0) {
      const { error } = await supabase
        .from('users')
        .update({ name: configString })
        .eq('id', existing[0].id)
      if (error) throw error
    } else {
      const { error } = await supabase
        .from('users')
        .insert({ name: configString })
      if (error) throw error
    }
    return { success: true, settings: cleanSettings }
  } catch (err) {
    console.error('Gagal menyimpan app settings ke database:', err)
    return { success: false, error: err.message, settings: cleanSettings }
  }
}
