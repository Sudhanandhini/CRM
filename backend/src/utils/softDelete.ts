import mongoose, { type Query, type Aggregate, type Schema } from 'mongoose';

/**
 * Soft delete: "deleting" sets deletedAt instead of removing the document, so it can be restored.
 * Every query hides deleted documents unless the filter mentions deletedAt itself
 * or the query is run with .setOptions({ withDeleted: true }).
 */
export default function softDelete(schema: Schema) {
  schema.add({ deletedAt: { type: Date, default: null, index: true }, deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' } });
  function hide(this: Query<unknown, unknown>) {
    if (this.getOptions().withDeleted || 'deletedAt' in this.getFilter()) return;
    this.where({ deletedAt: null });
  }
  ['find', 'findOne', 'countDocuments', 'findOneAndUpdate', 'updateOne', 'updateMany'].forEach((op) => schema.pre(op as 'find', hide));
  schema.pre('aggregate', function hideAgg(this: Aggregate<unknown>) {
    if (!(this.options as { withDeleted?: boolean }).withDeleted) this.pipeline().unshift({ $match: { deletedAt: null } });
  });
  schema.methods.softDelete = function del(this: any, user?: { _id?: unknown }) {
    this.deletedAt = new Date();
    this.deletedBy = user?._id;
    return this.save({ validateBeforeSave: false });
  };
}
