import { computed, ref, onBeforeUnmount, watch } from 'vue'

/**
 * Shared scroll/resize lifecycle for bucket-based virtual views.
 * Bucket geometry and request policy remain caller-owned.
 *
 * stickyElement and leadingElement (which scrolls away) take space above the buckets; contentOffset
 * is their height together.
 */
export function useVirtualScroll({ onLargeScrollJump = null, stickyElement = null, leadingElement = null } = {}) {
	const scrollContainer = ref(null)
	const scrollTop = ref(0)
	const viewportHeight = ref(800)
	const containerWidth = ref(0)
	const viewportWidth = ref(typeof window === 'undefined' ? 0 : window.innerWidth)
	const stickyOffset = ref(0)
	const leadingOffset = ref(0)
	const contentOffset = computed(() => stickyOffset.value + leadingOffset.value)

	let scrollRaf = null
	let lastScrollTop = 0
	let resizeObserver = null

	function onScroll() {
		if (scrollRaf !== null) return
		scrollRaf = requestAnimationFrame(() => {
			const element = scrollContainer.value
			if (element) {
				const nextScrollTop = element.scrollTop
				if (Math.abs(nextScrollTop - lastScrollTop) > viewportHeight.value * 2) {
					onLargeScrollJump?.(nextScrollTop, lastScrollTop)
				}
				lastScrollTop = nextScrollTop
				scrollTop.value = nextScrollTop
				viewportHeight.value = element.clientHeight
			}
			scrollRaf = null
		})
	}

	function scrollToOffset(top) {
		if (scrollRaf !== null) {
			cancelAnimationFrame(scrollRaf)
			scrollRaf = null
		}
		const nextTop = Math.max(0, top)
		lastScrollTop = nextTop
		scrollTop.value = nextTop
		if (scrollContainer.value) {
			scrollContainer.value.scrollTop = nextTop
			viewportHeight.value = scrollContainer.value.clientHeight
		}
	}

	function resetScroll() {
		scrollToOffset(0)
	}

	function measureStickyOffset(element = stickyElement?.value) {
		stickyOffset.value = element?.offsetHeight ?? 0
	}

	function measureLeadingOffset(element = leadingElement?.value) {
		leadingOffset.value = element?.offsetHeight ?? 0
	}

	function onWindowResize() {
		viewportWidth.value = window.innerWidth
		measureStickyOffset()
		measureLeadingOffset()
	}

	if (typeof window !== 'undefined') {
		window.addEventListener('resize', onWindowResize)
	}

	watch(() => [scrollContainer.value, stickyElement?.value ?? null, leadingElement?.value ?? null], ([element, sticky, leading]) => {
		resizeObserver?.disconnect()
		resizeObserver = null

		if (element) {
			containerWidth.value = element.clientWidth
			viewportHeight.value = element.clientHeight
		}
		measureStickyOffset(sticky)
		measureLeadingOffset(leading)
		if (typeof ResizeObserver === 'undefined') return

		resizeObserver = new ResizeObserver(entries => {
			for (const entry of entries) {
				if (entry.target === element) {
					containerWidth.value = entry.contentRect.width
					viewportHeight.value = entry.contentRect.height
				}
				if (entry.target === sticky) measureStickyOffset(sticky)
				if (entry.target === leading) measureLeadingOffset(leading)
			}
		})
		if (element) resizeObserver.observe(element)
		if (sticky) resizeObserver.observe(sticky)
		if (leading) resizeObserver.observe(leading)
	}, { flush: 'post' })

	onBeforeUnmount(() => {
		resizeObserver?.disconnect()
		resizeObserver = null
		if (typeof window !== 'undefined') {
			window.removeEventListener('resize', onWindowResize)
		}
		if (scrollRaf !== null) {
			cancelAnimationFrame(scrollRaf)
			scrollRaf = null
		}
	})

	return {
		scrollContainer,
		scrollTop,
		viewportHeight,
		containerWidth,
		viewportWidth,
		stickyOffset,
		contentOffset,
		stickyElement,
		onScroll,
		resetScroll,
		scrollToOffset,
	}
}
