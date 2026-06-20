import type { PgSelectStep } from "graphile-build-pg/@dataplan/pg";
import type { GraphQLObjectType, GraphQLOutputType } from "graphql";
import type { ConnectionStep } from "postgraphile/grafast";

import { EXPORTABLE } from "./EXPORTABLE.js";

const { version } = require("../package.json");

const pgAggregatesCloneSubplanWithoutPaginationSingle = EXPORTABLE(
  () =>
    function plan(
      $connection: ConnectionStep<any, any, any, any, any, PgSelectStep>
    ) {
      return $connection.cloneSubplanWithoutPagination("aggregate").single();
    },
  [],
  "pgAggregatesCloneSubplanWithoutPaginationSingle"
);

function tagToString(
  str: undefined | null | boolean | string | (string | boolean)[]
): string | undefined {
  if (!str || (Array.isArray(str) && str.length === 0)) {
    return undefined;
  }
  return Array.isArray(str) ? str.join("\n") : str === true ? " " : str;
}

const Plugin: GraphileConfig.Plugin = {
  name: "PgAggregatesAddSimpleCollectionAggregatesPlugin",
  description: "Adds the `aggregates` field to connections.",
  version,
  provides: ["aggregates"],

  schema: {
    hooks: {
      // Hook all connections to add the 'aggregates' field
      GraphQLObjectType_fields(fields, build, context) {
        const { fieldWithHooks } = context;
        if (!context.scope.isRootQuery) {
          return fields;
        }
        for (const resource of Object.values(build.pgResources)) {
          if (resource.parameters) {
            // Skip functions
            continue;
          }
          if (resource.codec.polymorphism) {
            // No thanks
            continue;
          }
          if (!resource.find || resource.isVirtual) {
            continue;
          }
          const type = build.getTypeByName(
            build.inflection.tableType(resource.codec)
          );
          if (!type) {
            continue;
          }
          if (
            !build.behavior.pgResourceMatches(resource, `resource:aggregates`)
          ) {
            return fields;
          }

          const AggregateContainerType = build.getTypeByName(
            build.inflection.aggregateContainerType({ resource })
          ) as GraphQLObjectType | undefined;

          if (
            !AggregateContainerType ||
            Object.keys(AggregateContainerType.getFields()).length === 0
          ) {
            // No aggregates for this connection, abort
            return fields;
          }
          if (
            !build.behavior.pgResourceMatches(resource, `resource:aggregates`)
          ) {
            return fields;
          }

          if (
            // TODO: this should not combine two behaviors... it should be one
            // that does both.
            build.behavior.pgResourceMatches(resource, "query:resource:list")
          ) {
            const fieldName = build.inflection.simpleCollectionAggregatesField(
              build.inflection.allRowsList(resource)
            );
            const deprecationReason = tagToString(
              resource.extensions?.tags?.deprecated
            );
            fields = build.extend(
              fields,
              {
                [fieldName]: fieldWithHooks(
                  {
                    fieldName,
                    pgFieldResource: resource,
                  },
                  () => ({
                    type: AggregateContainerType,
                    description: `Reads a set of \`${build.inflection.tableType(
                      resource.codec
                    )}\`.`,
                    plan: EXPORTABLE(
                      (resource) =>
                        function plan() {
                          return resource.find().clone("aggregate").single();
                        },
                      [resource]
                    ),
                    ...(deprecationReason ? { deprecationReason } : null),
                  })
                ),
              },
              `Adding 'all rows' list aggregate field for PgResource ${resource}`
            );
          }
        }
        return fields;
      },
    },
  },
};

export { Plugin as PgAggregatesAddSimpleCollectionAggregatesPlugin };
