// Runs once, on the first start of an empty /srv/topend/mongo (the image's docker-entrypoint-initdb.d).
// Every credential comes from the container's environment, filled from .env.prod.
const password = process.env.TOPEND_DB_PASSWORD;
if (!password) {
  throw new Error('TOPEND_DB_PASSWORD is empty: the topend user cannot be created');
}

db.getSiblingDB('topend').createUser({
  user: 'topend',
  pwd: password,
  roles: [{role: 'readWrite', db: 'topend'}],
});

// The root user answers only from inside the container (docker exec), never over the compose network.
const admin = db.getSiblingDB('admin');
admin.updateUser(process.env.MONGO_INITDB_ROOT_USERNAME, {
  authenticationRestrictions: [{clientSource: ['127.0.0.1', '::1']}],
});
