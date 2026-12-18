export function rankPhotos(photos) {
  return photos
    .map((photo) => ({ ...photo }))
    .sort((left, right) => right.score - left.score || left.photoIndex - right.photoIndex)
    .map((photo, index) => ({ ...photo, rank: index + 1 }));
}
