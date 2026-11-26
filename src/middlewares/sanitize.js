function cleanObjectInPlace(target) {
  if (!target || typeof target !== 'object') return;
  if (Array.isArray(target)) {
    for (let i = 0; i < target.length; i += 1) {
      cleanObjectInPlace(target[i]);
    }
    return;
  }

  for (const key of Object.keys(target)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete target[key];
      continue;
    }
    cleanObjectInPlace(target[key]);
  }
}

export function sanitizeRequest(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    cleanObjectInPlace(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    cleanObjectInPlace(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    cleanObjectInPlace(req.params);
  }
  next();
}
