// Round checkboxes, for the manager and for forms. The circle fills up, and then
// the check mark is drawn like with a pen: first its short leg, then the long one.
// Those are the lower and the right border of a box that's turned by 45 degrees
// around the point where the pen starts.
//
// Only transitions and no animations, so nothing moves when a page opens. No
// picture either, because a website's security settings could block that.
export const check = (box, radio, { size, line, back, fill, mark }) => `
${box}{appearance:none;position:relative;box-sizing:border-box;border:1.5px solid ${line};border-radius:50%;background:${back};box-shadow:inset 0 0 0 0 ${fill};cursor:pointer;transition:background-color 0s,box-shadow .2s ease-out,border-color .2s,scale .3s cubic-bezier(.3,2.2,.5,1)}
${box}:hover{border-color:${fill}}${box}:active{scale:.82}${box}:checked{border-color:${fill};background:${fill};box-shadow:inset 0 0 0 calc(${size} / 2) ${fill};transition-delay:.2s,0s,0s,0s}
${box}::before{content:"";position:absolute;box-sizing:border-box;left:calc(${size} * .2);bottom:calc(${size} * .42);width:0;height:0;border:solid ${mark};border-width:0 calc(${size} * .1) calc(${size} * .1) 0;transform-origin:0 100%;rotate:45deg;opacity:0;transition:opacity .1s,width 0s .1s,height 0s .1s}
${box}:checked::before{width:calc(${size} * .27);height:calc(${size} * .52);opacity:1;transition:opacity 0s .13s,width .1s ease-in .1s,height .2s ease-out .2s}
${radio}::before,${radio}:checked::before{inset:0;margin:auto;width:calc(${size} * .4);height:calc(${size} * .4);border:0;border-radius:50%;background:${mark};rotate:none;transform-origin:50%;scale:0;opacity:1;transition:scale .25s cubic-bezier(.3,2,.5,1)}${radio}:checked::before{scale:1}`;
