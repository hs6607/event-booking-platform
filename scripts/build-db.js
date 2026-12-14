const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const databasePath = path.join(__dirname, "..", "database.db");
const schemaPath = path.join(__dirname, "..", "db_schema.sql");

if (fs.existsSync(databasePath)) {
    fs.unlinkSync(databasePath);
}

const schema = fs.readFileSync(schemaPath, "utf8");
const db = new sqlite3.Database(databasePath);

db.exec(schema, function (err) {
    if (err) {
        console.error(err.message);
        db.close();
        process.exit(1);
        return;
    }

    db.close(function (closeErr) {
        if (closeErr) {
            console.error(closeErr.message);
            process.exit(1);
            return;
        }

        console.log("Database built from db_schema.sql");
    });
});
