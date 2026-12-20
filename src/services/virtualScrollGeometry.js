/**
 * Pure geometry helpers shared by bucket-based virtualized views.
 * Layout-specific values are supplied by the caller so view differences stay explicit.
 */

export function getGridMetrics(containerWidth, {
	minItemWidth = 180,
	gap = 3,
	horizontalPadding = 32,
	forcedColumns = null,
} = {}) {
	const availableWidth = forcedColumns
		? Math.max(0, containerWidth - horizontalPadding)
		: Math.max(minItemWidth, containerWidth - horizontalPadding)
	const columns = forcedColumns || Math.max(1, Math.floor((availableWidth + gap) / (minItemWidth + gap)))
	const itemWidth = Math.max(0, (availableWidth - (columns - 1) * gap) / columns)
	return { availableWidth, columns, itemWidth }
}

export function getResponsiveBucketGeometry({
	containerWidth,
	viewportWidth,
	gridBreakpoint = 480,
	forcedMobileColumns = 2,
	bucketPaddingBreakpoint = null,
	desktopHorizontalPadding = 32,
	mobileHorizontalPadding = 16,
	desktopVerticalChrome = 55,
	mobileVerticalChrome = 40,
}) {
	const narrowBucket = bucketPaddingBreakpoint !== null && viewportWidth <= bucketPaddingBreakpoint
	return {
		containerWidth,
		horizontalPadding: narrowBucket ? mobileHorizontalPadding : desktopHorizontalPadding,
		verticalChrome: narrowBucket ? mobileVerticalChrome : desktopVerticalChrome,
		forcedColumns: viewportWidth <= gridBreakpoint ? forcedMobileColumns : null,
	}
}

export function estimateGridBucketHeight(count, {
	containerWidth,
	minItemWidth = 180,
	gap = 3,
	horizontalPadding = 32,
	forcedColumns = null,
	verticalChrome = 0,
}) {
	const { columns, itemWidth } = getGridMetrics(containerWidth, {
		minItemWidth,
		gap,
		horizontalPadding,
		forcedColumns,
	})
	const rows = Math.ceil(Math.max(0, count) / columns)
	const gridHeight = rows > 0 ? rows * itemWidth + (rows - 1) * gap : 0
	return verticalChrome + gridHeight
}

/**
 * Height of the justified rows of PhotoGrid's masonry layout (a wrapping flexbox):
 * each item starts at ratio * rowHeight wide, a row takes items while they fit, and its
 * items then grow until the row is full. The last row keeps rowHeight (or less, when a
 * single wide item has to shrink to the width).
 *
 * @param {number[]} ratios width / height of each item, in order
 * @param {number} width available width
 * @param {number} rowHeight starting height of the items (--row-height)
 * @param {number} gap space between items and rows
 * @return {number}
 */
export function getJustifiedRowsHeight(ratios, width, rowHeight, gap) {
	if (ratios.length === 0 || width <= 0) return 0
	const rowHeights = []
	let rowRatio = 0
	let rowItems = 0
	let rowWidth = 0
	for (const ratio of ratios) {
		const basis = ratio * rowHeight
		if (rowItems > 0 && rowWidth + gap + basis > width) {
			rowHeights.push((width - gap * (rowItems - 1)) / rowRatio)
			rowRatio = rowItems = rowWidth = 0
		}
		rowWidth += (rowItems > 0 ? gap : 0) + basis
		rowRatio += ratio
		rowItems++
	}
	rowHeights.push(Math.min(rowHeight, (width - gap * (rowItems - 1)) / rowRatio))
	return rowHeights.reduce((sum, height) => sum + height, 0) + gap * (rowHeights.length - 1)
}

export function estimateMasonryBucketHeight(count, assets, {
	containerWidth,
	gap = 3,
	horizontalPadding = 32,
	forcedColumns = null,
	verticalChrome = 0,
	defaultRatio = 1,
	// Must match --row-height in PhotoGrid.vue; forcedColumns marks the narrow layout
	rowHeight = 200,
	narrowRowHeight = 120,
} = {}) {
	const width = Math.max(0, containerWidth - horizontalPadding)
	// The same ratio PhotoGrid gives an item
	const ratios = assets?.length
		? assets.map(asset => {
			if (asset?.ratio > 0) return asset.ratio
			if (asset?.width > 0 && asset?.height > 0) return asset.width / asset.height
			return defaultRatio
		})
		: new Array(Math.max(0, count)).fill(defaultRatio)
	return verticalChrome + getJustifiedRowsHeight(ratios, width, forcedColumns ? narrowRowHeight : rowHeight, gap)
}

export function getCumulativeOffsets(heights) {
	const offsets = []
	let total = 0
	for (const height of heights) {
		offsets.push(total)
		total += height
	}
	return offsets
}

export function getTotalHeight(heights, offsets = getCumulativeOffsets(heights)) {
	if (heights.length === 0) return 0
	const lastIndex = heights.length - 1
	return offsets[lastIndex] + heights[lastIndex]
}

export function getVirtualWindowIndices(heights, offsets, scrollTop, viewportHeight, overscan = 800, contentOffset = 0) {
	const contentScrollTop = scrollTop - contentOffset
	const top = contentScrollTop - overscan
	const bottom = contentScrollTop + viewportHeight + overscan
	const indices = []

	for (let i = 0; i < heights.length; i++) {
		const bucketTop = offsets[i]
		const bucketBottom = bucketTop + heights[i]
		if (bucketBottom >= top && bucketTop <= bottom) indices.push(i)
		if (bucketTop > bottom) break
	}

	return indices
}

export function getBucketIndexAtOffset(offsets, scrollTop, contentOffset = 0) {
	const contentScrollTop = scrollTop - contentOffset
	let index = 0
	for (let i = 0; i < offsets.length; i++) {
		if (offsets[i] <= contentScrollTop) index = i
		else break
	}
	return index
}

export function getBucketScrollOffset(buckets, offsets, targetBucket, contentOffset = 0, getBucketKey = bucket => bucket.timeBucket) {
	if (!targetBucket || !Array.isArray(buckets) || !Array.isArray(offsets)) return null
	const index = buckets.findIndex(bucket => getBucketKey(bucket) === targetBucket)
	if (index === -1 || index >= offsets.length) return null
	return contentOffset + offsets[index]
}

export function getWindowPriority(index, visibleIndices) {
	if (visibleIndices.length === 0) return 0
	const center = (visibleIndices[0] + visibleIndices[visibleIndices.length - 1]) / 2
	return Math.abs(index - center)
}

export function evictDistantBuckets(loadedKeys, protectedKeys, maxLoadedBuckets, unload) {
	if (loadedKeys.length <= maxLoadedBuckets) return []

	const evicted = []
	let remaining = loadedKeys.length
	for (const key of loadedKeys) {
		if (remaining <= maxLoadedBuckets) break
		if (protectedKeys.has(key)) continue
		unload(key)
		evicted.push(key)
		remaining--
	}
	return evicted
}

export function getLightboxAssetsInBucketOrder(buckets, assetsByBucket, activeBucketIndex, localIndex, getBucketKey = bucket => bucket.key) {
	const assets = []
	let index = 0
	for (let i = 0; i < buckets.length; i++) {
		const bucketAssets = assetsByBucket[getBucketKey(buckets[i])]
		if (!bucketAssets) continue
		if (i === activeBucketIndex) index = assets.length + localIndex
		assets.push(...bucketAssets)
	}
	return { assets, index }
}