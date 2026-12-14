const fs = require("fs");
const path = require("path");

const databasePath = path.join(__dirname, "..", "database.db");

if (fs.existsSync(databasePath)) {
    fs.unlinkSync(databasePath);
    console.log("database.db removed");
} else {
    console.log("database.db does not exist");
}
