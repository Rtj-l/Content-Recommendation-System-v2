import sqlite3
import os
from dotenv import load_dotenv

load_dotenv()

class MockResponse:
    def __init__(self, data=None, count=None):
        self.data = data
        self.count = count

class MockTable:
    def __init__(self, table_name, db_path):
        self.table_name = table_name
        self.db_path = db_path
        self.query_parts = []
        self.params = []
        self.limit_val = None
        self.order_by = None
        self.count_needed = False

    def _map_col(self, col):
        col_clean = col.strip()
        if self.table_name == 'interactions' and col_clean == 'action':
            return 'interaction_type'
        if self.table_name == 'content':
            if col_clean == 'content_id': return 'id'
            if col_clean == 'image_url': return 'image'
            if col_clean == 'sport': return 'category'
        return col_clean

    def select(self, columns, count=None):
        # Just select * to avoid complex mapping and missing column errors in SQLite
        self.query_parts.append(f"SELECT * FROM {self.table_name}")
        self.count_needed = (count == 'exact')
        return self

    def eq(self, column, value):
        column = self._map_col(column)
        if "WHERE" not in " ".join(self.query_parts):
            self.query_parts.append(f"WHERE {column} = ?")
        else:
            self.query_parts.append(f"AND {column} = ?")
        self.params.append(value)
        return self

    def in_(self, column, values):
        column = self._map_col(column)
        placeholders = ", ".join(["?" for _ in values])
        if "WHERE" not in " ".join(self.query_parts):
            self.query_parts.append(f"WHERE {column} IN ({placeholders})")
        else:
            self.query_parts.append(f"AND {column} IN ({placeholders})")
        self.params.extend(values)
        return self

    def order(self, column, desc=False):
        column = self._map_col(column)
        self.order_by = f"ORDER BY {column} {'DESC' if desc else 'ASC'}"
        return self

    def limit(self, val):
        self.limit_val = f"LIMIT {val}"
        return self

    def execute(self):
        # Handle insert if insert_sql is present
        if hasattr(self, 'insert_sql'):
            return self.execute_insert()

        sql = " ".join(self.query_parts)
        if self.order_by: sql += f" {self.order_by}"
        if self.limit_val: sql += f" {self.limit_val}"
        
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        
        try:
            cursor.execute(sql, self.params)
            rows = cursor.fetchall()
            data = [dict(row) for row in rows]
            
            # Map back 'interaction_type' to 'action' and 'id' to 'content_id'
            for item in data:
                if self.table_name == 'interactions':
                    if 'interaction_type' in item:
                        item['action'] = item.pop('interaction_type')
                if self.table_name == 'content':
                    if 'id' in item: item['content_id'] = str(item['id'])
                    if 'image' in item: item['image_url'] = item['image']
                    if 'category' in item: item['sport'] = item['category']
                    item['type'] = 'video'

            count = None
            if self.count_needed:
                count_sql = f"SELECT count(*) FROM {self.table_name}"
                where_parts = [p for p in self.query_parts if "WHERE" in p or "AND" in p]
                if where_parts:
                    count_sql += " " + " ".join(where_parts)
                cursor.execute(count_sql, self.params)
                count = cursor.fetchone()[0]
                
            return MockResponse(data=data, count=count)
        finally:
            conn.close()

    def insert(self, data):
        # Map 'action' to 'interaction_type' in insert keys
        mapped_data = {}
        for k, v in data.items():
            mapped_data[self._map_col(k)] = v
            
        columns = ", ".join(mapped_data.keys())
        placeholders = ", ".join(["?" for _ in mapped_data])
        sql = f"INSERT INTO {self.table_name} ({columns}) VALUES ({placeholders})"
        self.insert_sql = sql
        self.insert_params = list(mapped_data.values())
        return self

    def execute_insert(self):
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        try:
            cursor.execute(self.insert_sql, self.insert_params)
            conn.commit()
            return MockResponse(data=[])
        finally:
            conn.close()

class MockSupabase:
    def __init__(self, db_path):
        self.db_path = db_path

    def table(self, name):
        table_name = 'interactions' if name == 'events' else name
        return MockTable(table_name, self.db_path)

# Initialize mock client
db_path = os.path.join(os.path.dirname(__file__), "local_vortex.db")
supabase = MockSupabase(db_path)
