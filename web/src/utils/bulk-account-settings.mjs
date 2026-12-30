const rootKeys = [
  'plantingStrategy',
  'prioritize2x2Crops',
  'prioritizeGrowthTasks',
  'preferredSeedId',
  'bagSeedPriority',
  'bagSeedKnownIds',
  'bagSeedFallbackStrategy',
  'bagSeedMultiLandReservationEnabled',
  'bagSeedLandTypes',
  'plantOrderRandom',
  'plantDelaySeconds',
  'fertilizerBuyOrganicCount',
  'fertilizerBuyOrganicThresholdHours',
  'fertilizerBuyNormalCount',
  'fertilizerBuyNormalThresholdHours',
  'fertilizerBuyCheckIntervalMinutes',
  'goldenBugKeepCount',
  'goldenBugRoundLimit',
  'stealDelaySeconds',
  'stealMatureDelayMinutes',
]

// 这些是各账号专属的好友/玩家列表，批量保存时必须保留目标账号自己的数据，不能被源账号覆盖。
const automationExcludedKeys = new Set([
  'close_friend_auto_gids',
  'travel_auto_accept_uids',
  'qixi_friend_priority',
])

function cloneValue(value) {
  if (Array.isArray(value))
    return value.map(cloneValue)
  if (value && typeof value === 'object') {
    const copy = {}
    for (const [key, nested] of Object.entries(value))
      copy[key] = cloneValue(nested)
    return copy
  }
  return value
}

function pick(source, keys) {
  const result = {}
  for (const key of keys) {
    if (Object.hasOwn(source || {}, key) && source[key] !== undefined)
      result[key] = cloneValue(source[key])
  }
  return result
}

function pickAutomation(source) {
  const result = {}
  for (const [key, value] of Object.entries(source || {})) {
    if (automationExcludedKeys.has(key) || value === undefined)
      continue
    result[key] = cloneValue(value)
  }
  return result
}

function matchesExpected(expected, actual) {
  if (Array.isArray(expected)) {
    return Array.isArray(actual)
      && expected.length === actual.length
      && expected.every((value, index) => matchesExpected(value, actual[index]))
  }
  if (expected && typeof expected === 'object') {
    if (!actual || typeof actual !== 'object' || Array.isArray(actual))
      return false
    return Object.entries(expected).every(([key, value]) => (
      Object.hasOwn(actual, key) && matchesExpected(value, actual[key])
    ))
  }
  return Object.is(expected, actual)
}

function normalizeSettingsSnapshot(snapshot) {
  return {
    ...snapshot,
    plantingStrategy: snapshot?.plantingStrategy ?? snapshot?.strategy,
    preferredSeedId: snapshot?.preferredSeedId ?? snapshot?.preferredSeed,
  }
}

function collectMismatches(expected, actualSnapshot, requireComplete = true) {
  const actual = normalizeSettingsSnapshot(actualSnapshot)
  const mismatches = []
  for (const key of Object.keys(expected)) {
    if (key === 'automation')
      continue
    if (!Object.hasOwn(actual, key)) {
      if (requireComplete)
        mismatches.push(key)
      continue
    }
    if (!matchesExpected(expected[key], actual[key]))
      mismatches.push(key)
  }
  for (const [key, value] of Object.entries(expected.automation || {})) {
    if (!actual.automation || typeof actual.automation !== 'object' || !Object.hasOwn(actual.automation, key)) {
      if (requireComplete || Object.hasOwn(actual, 'automation'))
        mismatches.push(`automation.${key}`)
      continue
    }
    if (!matchesExpected(value, actual.automation[key]))
      mismatches.push(`automation.${key}`)
  }
  return mismatches
}

function assertApiSettingsResponse(response, stage) {
  if (response?.data?.ok !== true || !response.data.data)
    throw new Error(response?.data?.error || `${stage}失败`)
  return response.data.data
}

/**
 * 把当前账号的全部自动化开关（种植/好友/偷菜/神秘商人/稀有商店/活动/牧场/餐厅/总开关等）与
 * 种植施肥等账号设置保存到目标账号，并逐个回读核对保存结果；
 * 各账号专属的好友/玩家 GID 列表与未包含的全局设置保持目标账号原值。
 */
export async function saveBulkAccountSettings(api, accountId, sourceConfig) {
  const requestConfig = { headers: { 'x-account-id': accountId } }
  assertApiSettingsResponse(
    await api.get('/api/settings', requestConfig),
    '读取目标账号配置',
  )
  const payload = pick(sourceConfig, rootKeys)
  if (sourceConfig?.intervals && typeof sourceConfig.intervals === 'object')
    payload.intervals = cloneValue(sourceConfig.intervals)
  payload.automation = pickAutomation(sourceConfig?.automation)

  const saveResponse = await api.post('/api/settings/save', payload, requestConfig)
  const saveData = saveResponse?.data
  if (saveData?.saved !== true || !saveData.data)
    throw new Error(saveData?.error || '服务端未确认保存配置')

  const saveMismatches = collectMismatches(payload, saveData.data)
  if (saveMismatches.length)
    throw new Error(`保存快照字段不一致：${saveMismatches.join('、')}`)

  const targetAfter = assertApiSettingsResponse(
    await api.get('/api/settings', requestConfig),
    '回读目标账号配置',
  )
  const readbackMismatches = collectMismatches(payload, targetAfter, false)
  if (readbackMismatches.length)
    throw new Error(`保存后回读字段不一致：${readbackMismatches.join('、')}`)

  const unconfirmed = saveData.unconfirmed === true || saveData.status === 'unconfirmed'
  return {
    saved: true,
    workerConfirmed: saveData.confirmed === true,
    status: unconfirmed ? 'unconfirmed' : saveData.status === 'stopped' ? 'stopped' : 'confirmed',
    warning: unconfirmed
      ? saveData.error || '配置已保存，但运行中的账号尚未确认应用'
      : saveData.status === 'stopped' ? '配置已保存，账号停止时将在下次启动生效' : '',
  }
}
