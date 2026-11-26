import { GovernorateShipping } from '../models/GovernorateShipping.js';
import { asyncHandler } from '../utils/apiError.js';

export const listActiveGovernorates = asyncHandler(async (_req, res) => {
  const governorates = await GovernorateShipping.find({ isActive: true }).sort({
    fee: 1,
    createdAt: 1,
  });

  res.status(200).json({
    ok: true,
    governorates: governorates.map((g) => g.toJSON()),
  });
});
