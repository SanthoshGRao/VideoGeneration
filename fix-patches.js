const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "src/_designcombo/editor/control-item");

function processDir(directory) {
  const files = fs.readdirSync(directory);
  for (const file of files) {
    const fullPath = path.join(directory, file);
    if (fs.statSync(fullPath).isDirectory()) {
      processDir(fullPath);
    } else if (fullPath.endsWith(".tsx") || fullPath.endsWith(".ts")) {
      let content = fs.readFileSync(fullPath, "utf8");
      let changed = false;

      // Look for patch functions like:
      // const patch = (partial: Record<string, unknown>) => {
      //   dispatch(EDIT_OBJECT, {
      //     payload: { [trackItem.id]: { details: partial } },
      //   });
      // };
      if (content.includes("details: partial") && content.includes("EDIT_OBJECT")) {
        content = content.replace(
          /payload:\s*\{\s*\[trackItem\.id\]:\s*\{\s*details:\s*partial\s*\}\s*\}/g,
          "payload: { [trackItem.id]: { details: { ...(trackItem.details || {}), ...partial } } }"
        );
        changed = true;
      }

      // Look for direct EDIT_OBJECT dispatches:
      // details: { volume: v }
      const regex = /payload:\s*\{\s*\[([^\]]+)\]:\s*\{\s*details:\s*\{([^}]+)\}\s*\}\s*\}/g;
      content = content.replace(regex, (match, idStr, inner) => {
        if (inner.includes("...")) return match; // already spreading
        
        let targetId = idStr;
        if (targetId.includes("trackItem.id")) {
           return `payload: { [${idStr}]: { details: { ...(trackItem.details || {}), ${inner} } } }`;
        } else if (targetId === "id" || targetId.includes("id")) {
           return `payload: { [${idStr}]: { details: { ...(properties?.details || trackItem?.details || {}), ${inner} } } }`;
        }
        return match;
      });

      if (content !== fs.readFileSync(fullPath, "utf8")) {
        fs.writeFileSync(fullPath, content, "utf8");
        console.log("Updated", file);
      }
    }
  }
}

processDir(dir);
