<script setup lang="ts">
import { onMounted, ref } from 'vue'
import api from '@/api'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import { useToastStore } from '@/stores/toast'
import { useUserStore } from '@/stores/user'

const toast = useToastStore()
const userStore = useUserStore()
const cardKey = ref('')
const loading = ref(false)

// 免费领取卡密活动（管理员在「安全管理 → 免费领取活动」开启后显示）
const freeInfo = ref<any>(null)
const claiming = ref(false)
const freeGiftCode = ref('')

async function loadFreeInfo() {
  try {
    const { data } = await api.get('/api/free-claim/info', { skipErrorToast: true } as any)
    if (data?.ok && data.data)
      freeInfo.value = data.data
  }
  catch {}
}

async function claimAndRenew() {
  if (claiming.value)
    return
  claiming.value = true
  try {
    const { data } = await api.post('/api/free-claim/claim', {}, { skipErrorToast: true } as any)
    if (!data?.ok || !data?.data?.code)
      throw new Error(String(data?.error || '领取失败'))
    freeGiftCode.value = data.data.code
    const redeemed = await api.post('/api/cardkeys/redeem', { cardKey: data.data.code }, { skipErrorToast: true } as any)
    if (!redeemed.data?.ok)
      throw new Error(String(redeemed.data?.error || '自动续期失败，请手动复制卡密到上方兑换'))
    toast.success(`已领取免费卡密并续期 +${redeemed.data.data.days} 天`)
    freeGiftCode.value = ''
    await userStore.fetchUserInfo()
  }
  catch (e: any) {
    toast.error(e?.response?.data?.error || e?.message || '领取失败')
  }
  finally {
    claiming.value = false
    void loadFreeInfo()
  }
}

async function redeem() {
  if (!cardKey.value.trim()) {
    toast.warning('请输入卡密')
    return
  }
  loading.value = true
  try {
    const { data } = await api.post('/api/cardkeys/redeem', { cardKey: cardKey.value.trim() }, { skipErrorToast: true } as any)
    if (!data?.ok)
      throw new Error(data?.error || '兑换失败')
    toast.success(`续期成功，+${data.data.days} 天`)
    cardKey.value = ''
    await userStore.fetchUserInfo()
  }
  catch (e: any) {
    toast.error(e?.response?.data?.error || e?.message || '兑换失败')
  }
  finally {
    loading.value = false
  }
}

onMounted(() => { void loadFreeInfo() })
</script>

<template>
  <div class="ui-card rounded-xl p-4">
    <h4 class="mb-1 flex items-center gap-2 text-base font-bold">
      <div class="i-carbon-ticket" />
      卡密续期
    </h4>
    <p class="mb-3 text-xs text-gray-500">
      当前账号到期时间：{{ userStore.expiresAt ? new Date(userStore.expiresAt).toLocaleString() : '—' }}；到期前可用新卡密延长使用期限。
    </p>
    <div class="flex flex-wrap items-end gap-2">
      <div class="min-w-[240px] flex-1">
        <BaseInput v-model="cardKey" label="新卡密" placeholder="XXXX-XXXX-XXXX-XXXX" />
      </div>
      <BaseButton variant="primary" size="sm" :loading="loading" @click="redeem">
        兑换续期
      </BaseButton>
    </div>

    <div v-if="freeInfo?.enabled" class="mt-3 rounded-lg border border-dashed border-gray-300 px-3 py-2.5 text-xs dark:border-gray-600">
      <div class="flex flex-wrap items-center gap-2">
        <span class="i-carbon-gift text-sm text-[var(--theme-primary)]" />
        <span class="font-medium">{{ freeInfo.title }}</span>
        <span class="text-gray-500">免费领取 {{ freeInfo.days }} 天卡密（剩余 {{ freeInfo.remaining }} 张）</span>
        <BaseButton v-if="freeInfo.canClaim" variant="secondary" size="sm" :loading="claiming" @click="claimAndRenew">
          立即领取并续期
        </BaseButton>
        <span v-else class="text-gray-500">{{ freeInfo.reason || '暂不可领取' }}</span>
      </div>
      <p v-if="freeGiftCode" class="mt-1 text-gray-500">
        已领取卡密：<span class="font-mono select-all">{{ freeGiftCode }}</span>（自动续期失败时请手动复制到上方兑换）
      </p>
    </div>
  </div>
</template>
