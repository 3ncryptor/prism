import ts from "typescript";

const HTTP_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
const WRAPPER_MODULE = "@/lib/http/apiRoute";

function isExported(node: ts.Statement): boolean {
  return ts.canHaveModifiers(node) && Boolean(ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

/** Local name to original name, for imports from the wrapper module. */
function wrapperImports(file: ts.SourceFile): Map<string, string> {
  const names = new Map<string, string>();
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    if (statement.moduleSpecifier.text !== WRAPPER_MODULE) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) names.set(element.name.text, (element.propertyName ?? element.name).text);
  }
  return names;
}

/**
 * Names of the handlers a route file exports without one of the allowed
 * wrappers. Only `export const GET = wrapper(...)` counts as wrapped. Every
 * other way to export a handler is reported, because it can't be checked here.
 */
export function findUnwrappedHandlers(source: string, allowedWrappers: string[]): string[] {
  const file = ts.createSourceFile("route.ts", source, ts.ScriptTarget.Latest, true);
  const imports = wrapperImports(file);

  return file.statements.flatMap((statement) => {
    if (ts.isExportDeclaration(statement)) {
      if (!statement.exportClause) return ["*"];
      if (!ts.isNamedExports(statement.exportClause)) return [];
      return statement.exportClause.elements.map((e) => e.name.text).filter((name) => HTTP_METHODS.has(name));
    }
    if (!isExported(statement)) return [];
    if (ts.isFunctionDeclaration(statement)) {
      const name = statement.name?.text ?? "";
      return HTTP_METHODS.has(name) ? [name] : [];
    }
    if (!ts.isVariableStatement(statement)) return [];

    return statement.declarationList.declarations.flatMap(({ name, initializer }) => {
      if (!ts.isIdentifier(name)) return [name.getText()];
      if (!HTTP_METHODS.has(name.text)) return [];
      const called = initializer && ts.isCallExpression(initializer) && ts.isIdentifier(initializer.expression);
      const wrapper = called ? imports.get(initializer.expression.getText()) : undefined;
      return wrapper && allowedWrappers.includes(wrapper) ? [] : [name.text];
    });
  });
}
