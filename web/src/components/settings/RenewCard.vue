<script setup lang="ts">
import { ref } from 'vue'
import api from '@/api'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import { useToastStore } from '@/stores/toast'
import { useUserStore } from '@/stores/user'

const toast = useToastStore()
const userStore = useUserStore()
const cardKey = ref('')
const loading = ref(false)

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
  </div>
</template>
