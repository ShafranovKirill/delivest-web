<script setup lang="ts">
import { BranchInfoView } from '@/modules/branch'
import { BranchMap } from '@/modules/fulfillment'
</script>

<template>
  <BranchInfoView>
    <template #map="{ center, branchName }">
      <BranchMap
        :center="center"
        :zoom="16"
        :markers="[{ id: 'branch', lngLat: center, active: true, title: branchName }]"
      />
    </template>
  </BranchInfoView>
</template>
