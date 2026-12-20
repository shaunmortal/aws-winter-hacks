// Map.groupBy is missing on iPhones before iOS 17.4 and in Chrome before 117, so the app brings its own.
export const groupBy = (items, keyOf) => {
  const groups = new Map()
  for (const item of items) {
    const key = keyOf(item)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return groups
}
