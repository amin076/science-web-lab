// p5's bundled runtime assigns a free identifier before falling back to
// Function(...). Let it assign its own value under a no-eval CSP.
if (typeof window !== 'undefined' && !('regeneratorRuntime' in window)) {
  Object.defineProperty(window, 'regeneratorRuntime', {writable:true,configurable:true,value:undefined});
}
