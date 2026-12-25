// Stable, one-based placement positions for the ASYUT AQAR admin editor.
(() => {
  "use strict";

  function orderedRows(rows) {
    return (Array.isArray(rows) ? rows : [])
      .map((row, index) => ({ row, index }))
      .sort((a, b) => {
        const left = Number(a.row?.sort_order);
        const right = Number(b.row?.sort_order);
        return (Number.isFinite(left) ? left : 0) -
          (Number.isFinite(right) ? right : 0) || a.index - b.index;
      })
      .map(entry => entry.row);
  }

  function positionFor(rows, field, id) {
    const index = orderedRows(rows).findIndex(row =>
      row?.[field] !== null && row?.[field] !== undefined &&
      String(row[field]) === String(id)
    );
    return index < 0 ? null : index + 1;
  }

  function moveToPosition(rows, field, id, position, targetRow) {
    const sorted = orderedRows(rows);
    const target = sorted.find(row =>
      row?.[field] !== null && row?.[field] !== undefined &&
      String(row[field]) === String(id)
    ) || targetRow;
    if (!target) throw new Error("عنصر الترتيب غير موجود.");

    const remaining = sorted.filter(row => row !== target);
    const requested = Number(position);
    if (!Number.isInteger(requested) || requested < 1) {
      throw new Error("رقم الترتيب يجب أن يكون عددًا صحيحًا يبدأ من 1.");
    }
    remaining.splice(Math.min(requested - 1, remaining.length), 0, target);
    return remaining.map((row, index) => ({ row, sort_order: index }));
  }

  function removeAndReindex(rows, field, id) {
    return orderedRows(rows)
      .filter(row => row?.[field] === null || row?.[field] === undefined ||
        String(row[field]) !== String(id))
      .map((row, index) => ({ row, sort_order: index }));
  }

  window.AsyutContentPlacementOrder = {
    orderedRows,
    positionFor,
    moveToPosition,
    removeAndReindex
  };
})();
