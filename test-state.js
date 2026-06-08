const StateManager = require('@designcombo/state').default;
const state = new StateManager({ trackItemsMap: { '1': { id: '1', details: { a: 1, b: 2 } } } });

state.applyPatch({ payload: { '1': { details: { c: 3 } } } }, 'EDIT_OBJECT');
console.log(state.getState().trackItemsMap['1'].details);
