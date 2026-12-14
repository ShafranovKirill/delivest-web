import { createRouter, createWebHistory } from 'vue-router'
import { finishCheckoutChunkRecovery, recoverCheckoutChunk } from './checkoutChunkRecovery'
import { branchMiddleware } from './middleware/branch.middleware'
import MainLayout from '@/layouts/MainLayout.vue'
import MenuView from '@/modules/menu/views/MenuView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.path === from.path) return false
    return { top: 0, left: 0 }
  },
  routes: [
    {
      path: '/select-branch',
      name: 'select-branch',
      component: () => import('@/modules/branch/views/SelectBranchView.vue'),
    },
    {
      path: '/:slug',
      component: MainLayout,
      children: [
        {
          path: '',
          name: 'menu',
          component: MenuView,
        },
        { path: 'product/:productKey', name: 'menu-product', component: MenuView },
        { path: 'category/:categoryId', name: 'menu-category', component: MenuView },
        {
          path: 'promotions',
          name: 'promotions',
          component: () => import('@/modules/stock/views/StockView.vue'),
        },
        {
          path: 'branch-info',
          name: 'branch-info',
          component: () => import('@/modules/branch/views/BranchInfoView.vue'),
        },
        {
          path: 'contacts',
          name: 'contacts',
          component: () => import('@/modules/widgets/contacts/views/ContactsView.vue'),
        },
        {
          path: 'orders',
          name: 'my-orders',
          component: () => import('@/modules/account/views/MyOrdersView.vue'),
        },
        {
          path: 'stars',
          name: 'my-stars',
          component: () => import('@/modules/account/views/StarsView.vue'),
        },
        {
          path: 'addresses',
          name: 'my-addresses',
          component: () => import('@/modules/account/views/AddressesView.vue'),
        },
        {
          path: 'notification-channels',
          name: 'notification-channels',
          component: () => import('@/modules/notifications/views/NotificationChannelsView.vue'),
        },
        {
          path: 'legal/:kind(offer|terms|privacy|consent)',
          name: 'legal',
          component: () => import('@/modules/franchise/views/LegalDocumentView.vue'),
        },
        {
          path: 'checkout',
          name: 'checkout',
          component: () => import('@/modules/order/views/CheckoutView.vue'),
        },
        {
          path: 'checkout/order/:orderId',
          name: 'order-confirmation',
          component: () => import('@/modules/order/views/CheckoutView.vue'),
        },
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/select-branch',
    },
  ],
})

router.beforeEach(branchMiddleware)

function isCheckoutRoute(name: unknown) {
  return name === 'checkout' || name === 'order-confirmation'
}

router.onError((error, to) => {
  if (isCheckoutRoute(to.name) && recoverCheckoutChunk(error, router.resolve(to.fullPath).href))
    return
  console.error(error)
})

router.afterEach((to, _from, failure) => {
  if (!failure && isCheckoutRoute(to.name)) finishCheckoutChunkRecovery()
})

export default router
