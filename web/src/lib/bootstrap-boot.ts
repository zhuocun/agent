// Starts GET /api/bootstrap from the document so the request overlaps first-
// load scripts. ChatThread reuses this same Response. A second parallel call
// from a new visitor would mint a second guest account.

export function bootstrapBootScript(apiBase: string): string {
  const base = JSON.stringify(apiBase);
  return `(function(){try{if(location.pathname!=="/")return;if(window.__oluneBootstrap)return;var b=${base};var u=(b?b:"")+"/api/bootstrap";window.__oluneBootstrap=fetch(u,{credentials:"include"})}catch(e){}})();`;
}
