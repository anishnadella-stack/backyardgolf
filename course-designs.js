// ============================================================================
// COURSE DESIGNS — hand-made overrides on top of the automatic architect.
// Written by editor.html ("Export"), loaded by the game after the course data.
//
//   COURSE_DESIGNS[courseId][holeIndex] = {
//     arch, shape, contour, complex, land, mirror (+1/-1), rot,          // pick the designer's presets
//     greenLobes: [{x,y,a,b,rot}],      // green outline lobes (unit frame: x right, y away from the tee)
//     greenFeatures: [{k:"tilt"|"tier"|"ridge"|"blob"|"edge"|"crown"|"saddle"|"sculpt", ...}],
//     fairway: [{s0,s1,knots:[[s, halfLeft, halfRight], ...]}],   // yards along the centreline
//     landforms: [{type:"ridge"|"blob"|"tilt"|"ramp", ...}],
//     haz: [...], marks: [...], elev: {...}, routeDog, routeEnd,   // replace / extend the hole's own data
//   }
// Anything left out falls back to the course's style and the hole's own data.
// ============================================================================
var COURSE_DESIGNS = typeof COURSE_DESIGNS !== "undefined" ? COURSE_DESIGNS : {};
